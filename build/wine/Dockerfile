# The only Windows build step invokes the 32-bit DirectX shader compiler.
FROM debian:trixie-slim
ENV DEBIAN_FRONTEND=noninteractive
RUN dpkg --add-architecture i386 && apt-get -o Acquire::Retries=3 update && \
    apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
      wine wine32:i386 fonts-wine xvfb && \
    rm -rf /var/lib/apt/lists/*
WORKDIR /sh
