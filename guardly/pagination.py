from rest_framework.pagination import LimitOffsetPagination


class CappedLimitOffsetPagination(LimitOffsetPagination):
    """LimitOffset con tope: sin max_limit, `?limit=9999999` devolvería todo el historial."""

    max_limit = 500
