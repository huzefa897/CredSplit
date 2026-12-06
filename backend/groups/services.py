"""Group and member rules. Each function is one transaction and records its activity."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from .models import ExpenseGroup, GroupActivity, GroupCard, Member
from .queries import groups_for_user


class Conflict(APIException):
    """A rule the client can act on: 409 with a machine-readable code."""

    status_code = 409
    default_code = "conflict"

    def __init__(self, code: str, detail: str):
        super().__init__(detail=detail, code=code)
        self.detail = {"detail": detail, "code": code}


def clean_name(value: str) -> str:
    return " ".join((value or "").split())


def _record(group, actor, action, **details):
    GroupActivity.objects.create(group=group, actor=actor, action=action, details=details)


def _lock(group) -> ExpenseGroup:
    """Row-lock the group until the transaction ends and refresh it from the database. Every
    write checks its rules against the stored state, so a concurrent archive or member change
    can't slip past them."""
    ExpenseGroup.objects.select_for_update().only("pk").get(pk=group.pk)
    group.refresh_from_db()
    return group


def _lock_member(member) -> Member:
    """Lock the member's group, then re-read the member: a copy loaded before a concurrent
    change must not decide anything, and a member deleted meanwhile is a 404, never re-created
    by saving the copy."""
    member.group = _lock(member.group)
    try:
        member.refresh_from_db(fields=["name", "is_active", "user"])
    except Member.DoesNotExist:
        raise NotFound() from None
    return member


def _require_editable(group):
    if group.is_archived:
        raise Conflict("group_archived", "This group is archived. Restore it to change it.")


def _name_taken_error():
    return ValidationError({"name": ["You already have a group with this name."]})


def _save_group(group):
    try:
        with transaction.atomic():
            group.full_clean()
            group.save()
    except DjangoValidationError as exc:
        errors = exc.message_dict
        if set(errors) <= {"__all__"}:
            raise _name_taken_error() from None
        raise ValidationError(errors) from None
    except IntegrityError:
        raise _name_taken_error() from None


def create_group(owner, name: str, time_zone: str) -> ExpenseGroup:
    with transaction.atomic():
        group = ExpenseGroup(owner=owner, name=clean_name(name), time_zone=time_zone)
        _save_group(group)
        max_length = Member._meta.get_field("name").max_length
        name = clean_name(clean_name(owner.name)[:max_length]) or "Me"
        Member.objects.create(group=group, name=name, user=owner)
        _record(group, owner, "group_created", name=group.name)
    return group


def update_group(group, actor, *, name=None, time_zone=None) -> ExpenseGroup:
    with transaction.atomic():
        group = _lock(group)
        _require_editable(group)
        if name is not None and clean_name(name) != group.name:
            old, group.name = group.name, clean_name(name)
            _save_group(group)
            _record(group, actor, "group_renamed", old=old, new=group.name)
        if time_zone is not None and time_zone != group.time_zone:
            old, group.time_zone = group.time_zone, time_zone
            _save_group(group)
            _record(group, actor, "group_time_zone_changed", old=old, new=time_zone)
    return group


def archive_group(group, actor) -> ExpenseGroup:
    with transaction.atomic():
        group = _lock(group)
        _require_editable(group)
        group.archived_at = timezone.now()
        group.save(update_fields=["archived_at", "updated_at"])
        _record(group, actor, "group_archived")
    return group


def restore_group(group, actor) -> ExpenseGroup:
    with transaction.atomic():
        group = _lock(group)
        if not group.is_archived:
            return group
        group.archived_at = None
        try:
            with transaction.atomic():
                group.save(update_fields=["archived_at", "updated_at"])
        except IntegrityError:
            raise Conflict(
                "name_taken", "Another active group already has this name. Rename one first."
            ) from None
        _record(group, actor, "group_restored")
    return group


def add_member(group, actor, name: str) -> Member:
    with transaction.atomic():
        group = _lock(group)
        _require_editable(group)
        member = Member(group=group, name=clean_name(name))
        _save_member(member)
        _record(group, actor, "member_added", name=member.name)
    return member


def _save_member(member):
    try:
        with transaction.atomic():
            member.full_clean(validate_unique=False, validate_constraints=False)
            member.save()
    except IntegrityError:
        raise ValidationError(
            {"name": ["This group already has a member with this name."]}
        ) from None


def rename_member(member, actor, name: str) -> Member:
    with transaction.atomic():
        member = _lock_member(member)
        _require_editable(member.group)
        name = clean_name(name)
        if name != member.name:
            old, member.name = member.name, name
            _save_member(member)
            _record(member.group, actor, "member_renamed", old=old, new=name)
    return member


def set_member_active(member, actor, is_active: bool) -> Member:
    with transaction.atomic():
        member = _lock_member(member)
        group = member.group
        _require_editable(group)
        if is_active == member.is_active:
            return member
        if not is_active:
            if member.is_owner:
                raise Conflict("owner_member", "The owner's member can't be deactivated.")
            others = group.members.filter(is_active=True).exclude(pk=member.pk)
            if not others.exists():
                raise Conflict("last_active_member", "A group needs at least one active member.")
        member.is_active = is_active
        member.save(update_fields=["is_active", "updated_at"])
        _record(
            group,
            actor,
            "member_reactivated" if is_active else "member_deactivated",
            name=member.name,
        )
    return member


def delete_member(member, actor) -> None:
    with transaction.atomic():
        member = _lock_member(member)
        group = member.group
        _require_editable(group)
        if member.is_owner:
            raise Conflict("owner_member", "The owner's member can't be deleted.")
        if (
            member.is_active
            and not group.members.filter(is_active=True).exclude(pk=member.pk).exists()
        ):
            raise Conflict("last_active_member", "A group needs at least one active member.")
        name = member.name
        _reset_card_defaults(member, actor)
        try:
            with transaction.atomic():
                member.delete()
        except ProtectedError:
            raise Conflict(
                "member_in_use",
                "This member is part of a statement, so it can only be deactivated.",
            ) from None
        _record(group, actor, "member_deleted", name=name)


# --- the group's account and its cards (phase 03) -----------------------------------------------


def record_verified_statement(group, actor, *, account_last4: str, card_last4s) -> None:
    """What a verified statement tells the group: its account (the first one sets it; a different
    one switches it, which the upload already asked the person to confirm) and any card seen for
    the first time, which starts out as "ask each time" until a person answers (K2). Digits that
    are the account's own are payments and credits, never a card (K4)."""
    with transaction.atomic():
        group = _lock(group)
        if account_last4 and account_last4 != group.account_last4:
            old, group.account_last4 = group.account_last4, account_last4
            group.save(update_fields=["account_last4", "updated_at"])
            if old:
                _record(group, actor, "account_changed", old=old, new=account_last4)
            else:
                _record(group, actor, "account_set", account=account_last4)
        wanted = {c for c in card_last4s if c and c != group.account_last4}
        known = set(group.cards.filter(last4__in=wanted).values_list("last4", flat=True))
        new = sorted(wanted - known)
        GroupCard.objects.bulk_create(GroupCard(group=group, last4=last4) for last4 in new)
        if new:
            _record(group, actor, "cards_added", cards=new)


_UNSET = object()


def _lock_card(card, actor) -> GroupCard:
    """Lock the card's group (a 404 unless `actor` owns it) and re-read the card."""
    if not groups_for_user(actor).filter(pk=card.group_id).exists():
        raise NotFound()
    group = _lock(card.group)
    try:
        card.refresh_from_db()
    except GroupCard.DoesNotExist:
        raise NotFound() from None
    card.group = group
    return card


def update_card(card, actor, *, label=None, default=None, default_member=_UNSET) -> GroupCard:
    """Name a card and say what it is for. Answering at all confirms it (skipping is "ask")."""
    with transaction.atomic():
        card = _lock_card(card, actor)
        _require_editable(card.group)
        before = (card.label, card.default, card.default_member_id)
        if label is not None:
            card.label = clean_name(label)
        if default is not None:
            card.default = default
        if default_member is not _UNSET:
            card.default_member = default_member
        if card.default != GroupCard.Default.MEMBER:
            card.default_member = None
        try:
            card.full_clean(validate_unique=False, validate_constraints=False)
        except DjangoValidationError as exc:
            raise ValidationError(exc.message_dict) from None
        card.confirmed = True
        card.save()
        _record(
            card.group,
            actor,
            "card_updated",
            last4=card.last4,
            old={"label": before[0], "default": before[1]},
            new={"label": card.label, "default": card.default},
        )
    return card


def _reset_card_defaults(member, actor) -> None:
    """A member about to be deleted can't stay a card's default: those cards ask each time."""
    for card in member.group.cards.filter(default_member=member):
        card.default, card.default_member = GroupCard.Default.ASK, None
        card.save(update_fields=["default", "default_member", "updated_at"])
        _record(member.group, actor, "card_default_reset", last4=card.last4, member=member.name)
