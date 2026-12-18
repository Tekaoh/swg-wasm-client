FROM debian:trixie-slim
RUN apt-get -o Acquire::Retries=3 update && apt-get install -y --no-install-recommends g++-mingw-w64-i686-posix make python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /src
