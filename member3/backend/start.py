import os
from getpass import getpass

import uvicorn
from member3 import app


if __name__ == "__main__":
    if not os.getenv("OPENAI_API_KEY"):
        key = getpass("New OpenAI API key (hidden, Enter for offline demo): ").strip()
        if key:
            os.environ["OPENAI_API_KEY"] = key
    print("Open http://127.0.0.1:8035/ in your browser. Press Ctrl+C to stop.")
    uvicorn.run(app, host="127.0.0.1", port=8035)
