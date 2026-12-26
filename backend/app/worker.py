from arq.connections import RedisSettings
from app.config import settings

async def sample_task(ctx):
    return "ok"

class WorkerSettings:
    functions = [sample_task]
    redis_settings = RedisSettings.from_dsn(settings.redis_url)
