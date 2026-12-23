# Security design

- The application performs passive parsing only.
- It does not use HTTP clients, DNS lookups, browser automation, shell execution, or attachment execution.
- URLs are parsed as strings and displayed defanged (`hxxp`/`hxxps`, dots changed to `[.]`).
- Email input is capped at 1 MB.
- HTML is parsed for text and anchors; the interface displays extracted content as plain text.
- The network-isolation test replaces `socket.socket` with a function that raises.
- Do not treat a `Likely safe` verdict as proof of safety. The model is a triage aid.
- Only analyze emails you are authorized to inspect. Do not upload confidential mail to third-party services.
