# The shop's worker = TaskFlow's worker runtime + the shop's own task module.
# `base` is the taskflow-worker image (docker-compose passes it via additional_contexts).
FROM base
COPY shop_tasks.py ./shop_tasks.py
CMD ["taskflow-worker", "--tasks", "shop_tasks"]
