import uvicorn

if __name__ == "__main__":
    uvicorn.run("apps.backend.main:app", host="127.0.0.1", port=8006, reload=True)
