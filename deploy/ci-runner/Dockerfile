# One self-hosted GitHub Actions runner with its own Docker (docs/devops/ci-runner.md).
FROM ubuntu:24.04

# The runner updates itself after it is registered. This version only has to be new enough to register.
ARG RUNNER_VERSION=2.339.1
ARG RUNNER_SHA256_X64=54f810059f43463d2caf9d57fec2fc04fab8f57fd207c6d77be57ff7f07ba11f
ARG RUNNER_SHA256_ARM64=e281e58381a03c67a5f4387b0323ac57c879e24872a46e14570b1ef0690f49d0

ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
RUN apt-get update -q && apt-get install -y -q --no-install-recommends \
      ca-certificates curl docker-buildx docker-compose-v2 docker.io gh git iptables jq libicu74 \
      python3 sudo unzip xz-utils zip \
    && rm -rf /var/lib/apt/lists/*

# Same as GitHub's own machines: the job user can use sudo (Playwright installs system packages) and Docker.
RUN useradd -m -s /bin/bash -G docker runner \
    && echo 'runner ALL=(ALL) NOPASSWD:ALL' >/etc/sudoers.d/runner

RUN arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) name=x64; sum="$RUNNER_SHA256_X64" ;; \
      arm64) name=arm64; sum="$RUNNER_SHA256_ARM64" ;; \
      *) echo "unsupported: $arch" >&2; exit 1 ;; \
    esac; \
    curl -fsSL -o /tmp/runner.tgz "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/actions-runner-linux-$name-$RUNNER_VERSION.tar.gz" \
    && echo "$sum  /tmp/runner.tgz" | sha256sum -c - \
    && tar -xzf /tmp/runner.tgz -C /home/runner && rm /tmp/runner.tgz \
    && chown -R runner:runner /home/runner

COPY entrypoint.sh /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["run"]
