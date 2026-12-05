from rest_framework import serializers

from .models import User


class MeSerializer(serializers.ModelSerializer):
    """The signed-in person. API JSON is camelCase with explicit fields: add a field here (and to
    the app's type) rather than exposing the whole model."""

    class Meta:
        model = User
        fields = ("id", "name", "email")
        read_only_fields = fields
