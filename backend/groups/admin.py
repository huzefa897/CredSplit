from django.contrib import admin

from .models import ExpenseGroup, GroupActivity, Member


class MemberInline(admin.TabularInline):
    model = Member
    extra = 0


@admin.register(ExpenseGroup)
class ExpenseGroupAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "time_zone", "archived_at")
    search_fields = ("name", "owner__email", "owner__name")
    inlines = [MemberInline]


@admin.register(GroupActivity)
class GroupActivityAdmin(admin.ModelAdmin):
    list_display = ("at", "group", "actor", "action")
    readonly_fields = ("group", "actor", "action", "details", "at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
