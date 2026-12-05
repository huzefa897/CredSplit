ME_URL = "/api/v1/me/"


def test_returns_only_explicit_fields(signed_in_client, user):
    response = signed_in_client.get(ME_URL)

    assert response.status_code == 200
    assert response.json() == {"id": user.id, "name": "", "email": user.email}


def test_returns_the_name(signed_in_client, user):
    user.name = "Test Person"
    user.save()

    assert signed_in_client.get(ME_URL).json()["name"] == "Test Person"


def test_needs_sign_in(api_client, db):
    response = api_client.get(ME_URL)

    assert response.status_code == 401
    assert response["WWW-Authenticate"] == "Bearer"
