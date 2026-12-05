from rest_framework.decorators import api_view
from rest_framework.response import Response

from .serializers import MeSerializer


@api_view(["GET"])
def me(request):
    """The signed-in person."""
    return Response(MeSerializer(request.user).data)
