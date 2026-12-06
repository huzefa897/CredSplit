from django.contrib import admin

from .models import ExpenseGroup, GroupActivity, Member


class ViewOnlyMixin:
    """Groups and members change only through groups/services.py, which enforces the rules
    (owner's member, last active member, archived) and records the activity. Admin only reads."""

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class MemberInline(ViewOnlyMixin, admin.TabularInline):
    model = Member
    extra = 0


@admin.register(ExpenseGroup)
class ExpenseGroupAdmin(ViewOnlyMixin, admin.ModelAdmin):
    list_display = ("name", "owner", "time_zone", "archived_at")
    search_fields = ("name", "owner__email", "owner__name")
    inlines = [MemberInline]


@admin.register(GroupActivity)
class GroupActivityAdmin(ViewOnlyMixin, admin.ModelAdmin):
    list_display = ("at", "group", "actor", "action")
    readonly_fields = ("group", "actor", "action", "details", "at")
