from rest_framework import pagination


class PageNumberPagination(pagination.PageNumberPagination):
    """The API's list shape: {count, next, previous, results}, ?page=N (from 1).

    A view picks another size with a subclass (page_size = 12). Clients can't choose the size:
    page_size_query_param is unset, so nobody can ask for every row at once.
    """

    page_size = 20
