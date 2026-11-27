# taskflow-client

Zero-dependency Python client for TaskFlow.

```python
from taskflow_client import TaskFlow, verify_signature

tf = TaskFlow("http://localhost:8080", api_key="dev-secret-key")
job = tf.enqueue("send_email", {"to": "ada@example.com"}, delay="10m", idempotency_key="welcome:42")
done = tf.wait_for(job["id"])
```

`enqueue()` always sends an `Idempotency-Key` and retries 5xx/network errors with the same key, so it's safe to retry.

Verify requests from TaskFlow (HTTP targets and callbacks) using the **raw** body:

```python
@app.post("/jobs/invoice")
def invoice():
    if not verify_signature(
        SECRET, request.get_data(), request.headers.get("X-TaskFlow-Signature")
    ):
        abort(401)
    ...
```
