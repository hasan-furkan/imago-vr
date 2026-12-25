# Putting the page on a server

From the root of the repository:

```
docker build -t imago-vr .
docker run --rm -p 127.0.0.1:8080:8080 imago-vr
```

The image builds the page with Node and serves it with nginx as an unprivileged user on port 8080. `/healthz` answers `ok`.

- **https is needed.** Browsers give WebXR and the microphone only to secure pages. The proxy in front of the container has to bring the certificate; the container itself speaks plain http.
- **Headers** are in `security-headers.conf`. A proxy must not replace `Permissions-Policy`: without `xr-spatial-tracking` and `microphone` for the page itself, the headset cannot enter and the breath is not heard.
- **Caching:** files under `/assets/` have a hash in their name and stay for a year. Everything else is asked for again after an hour, the page itself every time.
- **Two addresses:** the page works at `/` and at `/vr/`. Under `/vr/` it may be held in an iframe by a page of the same origin (`docs/EMBEDDING.md`), elsewhere by nobody. A proxy that sends `/vr/` here must keep the prefix: the headers are chosen by it.
- **The old host:** `imago-vr.ihfk.me` answers `/` and `/index.html` with a 302 to `https://imago.ihfk.me/vr/`, the query kept. Its other files are still served. The proxy must pass the `Host` header on.
