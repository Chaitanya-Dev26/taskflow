"""TaskFlow client (standard library only).

from taskflow_client import TaskFlow

tf = TaskFlow("http://localhost:8080", api_key="...")
job = tf.enqueue("send_email", {"to": "ada@example.com"}, delay="10m")
done = tf.wait_for(job["id"])
"""

from .client import TaskFlow, TaskFlowError
from .duration import parse_duration
from .signature import SIGNATURE_HEADER, verify_signature

__all__ = ["SIGNATURE_HEADER", "TaskFlow", "TaskFlowError", "parse_duration", "verify_signature"]
