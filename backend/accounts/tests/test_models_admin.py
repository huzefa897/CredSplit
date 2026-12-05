from unittest import mock

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse

from accounts.firebase import FirebaseUnavailableError


class UserModelTests(TestCase):
    def setUp(self):
        self.User = get_user_model()

    def test_is_the_configured_user_model(self):
        self.assertEqual(self.User._meta.label, "accounts.User")

    def test_several_people_can_exist_without_a_firebase_uid(self):
        self.User.objects.create_user(username="admin-one")
        self.User.objects.create_user(username="admin-two")

        self.assertEqual(self.User.objects.filter(firebase_uid__isnull=True).count(), 2)

    def test_firebase_uid_is_unique(self):
        self.User.objects.create_user(username="one", firebase_uid="uid-1")

        with self.assertRaises(IntegrityError):
            self.User.objects.create_user(username="two", firebase_uid="uid-1")

    def test_email_is_unique_ignoring_case_but_optional(self):
        self.User.objects.create_user(username="one", email="owner@example.com")
        self.User.objects.create_user(username="admin-one")
        self.User.objects.create_user(username="admin-two")

        with self.assertRaises(IntegrityError):
            self.User.objects.create_user(username="two", email="OWNER@example.com")

    def test_clean_lowercases_and_trims_the_email(self):
        user = self.User(username="p", email="  Owner@Example.COM ")
        user.full_clean(exclude=["password"])

        self.assertEqual(user.email, "owner@example.com")

    def test_is_shown_by_name_or_email_or_username(self):
        self.assertEqual(
            str(self.User(username="x", name="Ada Lovelace", email="a@example.com")), "Ada Lovelace"
        )
        self.assertEqual(str(self.User(username="x", email="o@example.com")), "o@example.com")
        self.assertEqual(str(self.User(username="admin")), "admin")

    def test_name_is_optional_and_tidied(self):
        user = self.User(username="p", name="  Ada   Lovelace ")
        user.full_clean(exclude=["password"])

        self.assertEqual(user.name, "Ada Lovelace")
        self.User(username="q").full_clean(exclude=["password"])


CHANGE_FORM = {
    "name": "",
    "is_active": "on",
    "username": "p",
    "date_joined_0": "2026-10-05",
    "date_joined_1": "10:00:00",
}


# Firebase is never called: ending sessions when an email changes is mocked.
@mock.patch("accounts.services.revoke_firebase_sessions")
class PersonAdminTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.admin = self.User.objects.create_superuser(username="admin", password="pass")
        self.client.force_login(self.admin)

    def add(self, **data):
        return self.client.post(
            reverse("admin:accounts_user_add"), {"name": "", "email": "", **data}
        )

    def change(self, person, **data):
        url = reverse("admin:accounts_user_change", args=[person.pk])
        return self.client.post(url, {**CHANGE_FORM, "username": person.username, **data})

    def test_groups_are_hidden(self, _revoke):
        self.assertFalse(admin.site.is_registered(Group))

    def test_list_shows_people_by_name(self, _revoke):
        self.User.objects.create_user(
            username="firebase-abc",
            firebase_uid="uid-1",
            name="Ada Lovelace",
            email="a@example.com",
        )

        response = self.client.get(reverse("admin:accounts_user_changelist"))

        self.assertContains(response, "Ada Lovelace")
        self.assertNotContains(response, "firebase-abc")

    def test_people_can_be_found_by_name(self, _revoke):
        found = self.User.objects.create_user(username="a", name="Ada Lovelace")
        other = self.User.objects.create_user(username="b", name="Someone Else")

        response = self.client.get(reverse("admin:accounts_user_changelist"), {"q": "ada"})

        self.assertIn(found, response.context["cl"].result_list)
        self.assertNotIn(other, response.context["cl"].result_list)

    def test_filters_by_app_sign_in(self, _revoke):
        linked = self.User.objects.create_user(
            username="l", email="l@example.com", firebase_uid="u"
        )
        waiting = self.User.objects.create_user(username="w", email="w@example.com")
        no_email = self.User.objects.create_user(username="n")
        url = reverse("admin:accounts_user_changelist")

        for value, expected in [
            ("yes", {linked, waiting}),
            ("waiting", {waiting}),
            ("no", {no_email, self.admin}),
        ]:
            with self.subTest(value=value):
                response = self.client.get(url, {"app_sign_in": value})
                self.assertEqual(set(response.context["cl"].result_list), expected)

    def test_adding_a_person_invites_their_google_email(self, revoke):
        response = self.add(name="New Person", email=" New@Example.com")

        person = self.User.objects.get(email="new@example.com")
        self.assertRedirects(response, reverse("admin:accounts_user_change", args=[person.pk]))
        self.assertIsNone(person.firebase_uid)  # linked at their first sign-in
        self.assertEqual(person.name, "New Person")
        self.assertFalse(person.has_usable_password())
        self.assertFalse(person.is_staff)
        revoke.assert_not_called()

    def test_adding_needs_a_valid_unique_email(self, _revoke):
        self.User.objects.create_user(username="x", email="taken@example.com")

        for email in ["", "not-an-email", "TAKEN@example.com"]:
            with self.subTest(email=email):
                self.assertEqual(self.add(email=email).status_code, 200)
        self.assertEqual(self.User.objects.count(), 2)

    def test_change_page_sections(self, _revoke):
        person = self.User.objects.create_user(
            username="p", firebase_uid="uid-1", email="p@example.com"
        )

        response = self.client.get(reverse("admin:accounts_user_change", args=[person.pk]))

        for text in ["Profile", "Admin portal access", "Technical"]:
            self.assertContains(response, text)
        self.assertContains(response, 'name="name"')
        self.assertContains(response, 'name="email"')
        self.assertNotContains(response, 'name="firebase_uid"')  # read-only reference
        self.assertNotContains(response, 'name="first_name"')

    def test_changing_the_email_unlinks_google_and_signs_the_person_out(self, revoke):
        person = self.User.objects.create_user(
            username="p", firebase_uid="uid-1", email="p@example.com"
        )

        response = self.change(person, name="Renamed Person", email="new@example.com")

        self.assertEqual(response.status_code, 302)
        revoke.assert_called_once_with("uid-1")
        person.refresh_from_db()
        self.assertEqual(person.email, "new@example.com")
        self.assertEqual(person.name, "Renamed Person")
        self.assertIsNone(person.firebase_uid)

    def test_other_changes_keep_the_google_link(self, revoke):
        person = self.User.objects.create_user(
            username="p", firebase_uid="uid-1", email="p@example.com"
        )

        self.assertEqual(
            self.change(person, email="P@example.com", name="Renamed").status_code, 302
        )

        revoke.assert_not_called()
        person.refresh_from_db()
        self.assertEqual(person.firebase_uid, "uid-1")

    def test_a_firebase_failure_while_saving_rolls_everything_back(self, revoke):
        revoke.side_effect = FirebaseUnavailableError("down")
        person = self.User.objects.create_user(
            username="p", firebase_uid="uid-1", email="p@example.com"
        )

        response = self.change(person, email="", name="Renamed")

        self.assertEqual(response.status_code, 302)
        messages = [str(m) for m in response.wsgi_request._messages]
        self.assertTrue(any("Couldn't reach Firebase" in m for m in messages))
        person.refresh_from_db()
        self.assertEqual(
            (person.email, person.name, person.firebase_uid), ("p@example.com", "", "uid-1")
        )
