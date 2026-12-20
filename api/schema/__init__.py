import strawberry

from api.schema.queries import Query

schema = strawberry.Schema(query=Query)

__all__ = ["schema"]
