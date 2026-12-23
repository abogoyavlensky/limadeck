# Linux build and end-to-end test environment for LimaDeck.
# Runs the Tauri app under Xvfb, drives it with tauri-driver + WebKitWebDriver,
# against a real limactl using QEMU with /dev/kvm passed through.
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential curl ca-certificates git file pkg-config xz-utils \
      libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
      librsvg2-dev libxdo-dev libssl-dev \
      webkit2gtk-driver xvfb xauth dbus-x11 \
      qemu-system-x86 qemu-utils openssh-client \
      fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

ARG NODE_VERSION=24.11.1
RUN curl -fsSL https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz \
      | tar -xJ -C /usr/local --strip-components=1

ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
ARG RUST_VERSION=1.96.0
# CI installs the same tauri-driver and Lima on its runner (ci.yml, e2e).
ARG TAURI_DRIVER_VERSION=2.2.0
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal \
      --default-toolchain ${RUST_VERSION} -c clippy -c rustfmt \
    && cargo install tauri-driver --locked --version ${TAURI_DRIVER_VERSION} \
    && chmod -R a+rwX /opt/rustup /opt/cargo

ARG LIMA_VERSION=2.3.0
RUN cd /tmp && curl -fsSLO https://github.com/lima-vm/lima/releases/download/v${LIMA_VERSION}/lima-${LIMA_VERSION}-Linux-x86_64.tar.gz \
    && curl -fsSL https://github.com/lima-vm/lima/releases/download/v${LIMA_VERSION}/SHA256SUMS | grep " lima-${LIMA_VERSION}-Linux-x86_64.tar.gz$" | sha256sum -c - \
    && tar -xzf lima-${LIMA_VERSION}-Linux-x86_64.tar.gz -C /usr/local \
    && rm lima-${LIMA_VERSION}-Linux-x86_64.tar.gz

# UEFI firmware for x86_64 guests under QEMU.
RUN apt-get update && apt-get install -y --no-install-recommends ovmf \
    && rm -rf /var/lib/apt/lists/*

# Lima refuses root and needs a passwd entry for the user it runs as, so the
# container runs as a user with the host's uid (e2e/dev.sh passes it).
ARG UID=1000
RUN (getent passwd "$UID" | cut -d: -f1 | xargs -r userdel -r) \
    && useradd -u "$UID" -m -d /home/dev -s /bin/bash dev \
    && mkdir -p /cache && chown dev /cache
ENV HOME=/home/dev CARGO_TARGET_DIR=/cache/target
USER dev
WORKDIR /work
