FROM debian:trixie-slim
RUN apt-get -o Acquire::Retries=3 update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends emscripten cmake ninja-build python3 python3-yaml pkg-config xz-utils make git libxml2-utils ripgrep ca-certificates bison flex && rm -rf /var/lib/apt/lists/*
ENV PYTHONDONTWRITEBYTECODE=1
WORKDIR /work
RUN emcc --version && echo 'int main(){}' | em++ -x c++ - -O1 -o /tmp/probe.js && node /tmp/probe.js
