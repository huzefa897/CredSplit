"""Group and member rules. Each function is one transaction and records its activity."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from .models import ExpenseGroup, GroupActivity, Member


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
        try:
            with transaction.atomic():
                member.delete()
        except ProtectedError:
            raise Conflict(
                "member_in_use",
                "This member is part of a statement, so it can only be deactivated.",
            ) from None
        _record(group, actor, "member_deleted", name=name)
