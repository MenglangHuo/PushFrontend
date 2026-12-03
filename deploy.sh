#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Build, Transfer & Deploy Push-Frontend Docker Image to Remote Server
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Optional local deploy config file (.env.deploy)
if [[ -f "${SCRIPT_DIR}/.env.deploy" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/.env.deploy"
  set +a
fi

# Defaults (can also be overridden via environment variables, .env.deploy, or CLI flags)
IMAGE_NAME="${IMAGE_NAME:-push-frontend}"
IMAGE_TAG="${IMAGE_TAG:-$(date +%Y%m%d-%H%M%S)}"
CONTAINER_NAME="${CONTAINER_NAME:-push-frontend}"
PLATFORM="${PLATFORM:-}"
HOST_PORT="${HOST_PORT:-8085}"
BIND_ADDR="${BIND_ADDR:-127.0.0.1}"

REMOTE_USER="${REMOTE_USER:-}"
REMOTE_HOST="${REMOTE_HOST:-}"
SSH_PORT="${SSH_PORT:-22}"
SSH_KEY="${SSH_KEY:-}"
REMOTE_TMP_DIR="${REMOTE_TMP_DIR:-/tmp}"

BUILD_ONLY=false
NO_CACHE=false
LOCAL_TAR=""

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS] [user@server]

Build the Docker image locally, export it as a compressed tarball, transfer it
to the remote server over SSH, and restart the frontend container.

Options:
  -s, --server <user@host>   Remote SSH target (or host when REMOTE_USER is set)
  -u, --user <user>          SSH username (default: ${REMOTE_USER:-none})
  -p, --port <port>          Host port mapped to container :80 (default: ${HOST_PORT})
  -b, --bind <ip>            Host bind address (default: ${BIND_ADDR})
  -n, --name <name>          Container name (default: ${CONTAINER_NAME})
  -t, --tag <tag>            Docker image tag (default: timestamp ${IMAGE_TAG})
      --platform <platform>  Target platform (default: auto-detect remote server, or linux/amd64)
      --ssh-port <port>      SSH port (default: ${SSH_PORT})
  -i, --identity <key_path>  Path to SSH private key
      --build-only           Only build and export .tar.gz locally (no transfer)
      --no-cache             Build Docker image with --no-cache
  -h, --help                 Show this help message

Examples:
  ./$(basename "$0") -s ec2-user@44.236.62.255 -i ~/.ssh/id_rsa
  REMOTE_USER=ec2-user REMOTE_HOST=44.236.62.255 SSH_KEY=~/.ssh/id_rsa ./$(basename "$0")
  ./$(basename "$0") --build-only --platform linux/amd64
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -s|--server)
      REMOTE_HOST="$2"; shift 2 ;;
    -u|--user)
      REMOTE_USER="$2"; shift 2 ;;
    -p|--port)
      HOST_PORT="$2"; shift 2 ;;
    -b|--bind)
      BIND_ADDR="$2"; shift 2 ;;
    -n|--name)
      CONTAINER_NAME="$2"; shift 2 ;;
    -t|--tag)
      IMAGE_TAG="$2"; shift 2 ;;
    --platform)
      PLATFORM="$2"; shift 2 ;;
    --ssh-port)
      SSH_PORT="$2"; shift 2 ;;
    -i|--identity)
      SSH_KEY="$2"; shift 2 ;;
    --build-only)
      BUILD_ONLY=true; shift ;;
    --no-cache)
      NO_CACHE=true; shift ;;
    -h|--help)
      usage; exit 0 ;;
    -*)
      echo "Error: Unknown option: $1" >&2
      usage
      exit 1 ;;
    *)
      if [[ -z "$REMOTE_HOST" ]]; then
        REMOTE_HOST="$1"; shift
      else
        echo "Error: Unexpected argument: $1" >&2
        usage
        exit 1
      fi
      ;;
  esac
done

# Build SSH target (combine REMOTE_USER + REMOTE_HOST if needed)
SSH_TARGET="$REMOTE_HOST"
if [[ -n "$SSH_TARGET" && "$SSH_TARGET" != *@* && -n "$REMOTE_USER" ]]; then
  SSH_TARGET="${REMOTE_USER}@${SSH_TARGET}"
fi

# Expand leading ~ in SSH_KEY if passed via env var
if [[ -n "$SSH_KEY" ]]; then
  SSH_KEY="${SSH_KEY/#\~/$HOME}"
fi

if [[ "$BUILD_ONLY" == false && -z "$SSH_TARGET" ]]; then
  echo "Error: Remote server (user@host) is required unless --build-only is set." >&2
  usage
  exit 1
fi

command -v docker >/dev/null 2>&1 || { echo "Error: docker is not installed." >&2; exit 1; }

SSH_OPTS=(-p "$SSH_PORT" -o StrictHostKeyChecking=accept-new)
SCP_OPTS=(-P "$SSH_PORT" -o StrictHostKeyChecking=accept-new)
if [[ -n "$SSH_KEY" ]]; then
  if [[ ! -f "$SSH_KEY" ]]; then
    echo "Error: SSH key not found at: $SSH_KEY" >&2
    exit 1
  fi
  SSH_OPTS+=(-i "$SSH_KEY")
  SCP_OPTS+=(-i "$SSH_KEY")
fi

# Auto-detect remote architecture if --platform was not specified
if [[ -z "$PLATFORM" ]]; then
  if [[ "$BUILD_ONLY" == false ]]; then
    echo "==> Detecting target architecture on ${SSH_TARGET}..."
    REMOTE_ARCH="$(ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "uname -m" | tr -d '[:space:]')"
    case "$REMOTE_ARCH" in
      x86_64|amd64)   PLATFORM="linux/amd64" ;;
      aarch64|arm64)  PLATFORM="linux/arm64" ;;
      *)
        echo "Warning: Unknown remote arch '${REMOTE_ARCH}', falling back to linux/amd64." >&2
        PLATFORM="linux/amd64" ;;
    esac
  else
    PLATFORM="linux/amd64"
  fi
fi

cleanup() {
  if [[ "$BUILD_ONLY" == false && -n "$LOCAL_TAR" && -f "$LOCAL_TAR" ]]; then
    rm -f "$LOCAL_TAR"
  fi
}
trap cleanup EXIT

FULL_IMAGE="${IMAGE_NAME}:${IMAGE_TAG}"
LATEST_IMAGE="${IMAGE_NAME}:latest"

echo "==> [1/4] Building Docker image ${FULL_IMAGE} (platform: ${PLATFORM})..."
BUILD_ARGS=(
  --platform "$PLATFORM"
  -t "$FULL_IMAGE"
  -t "$LATEST_IMAGE"
)
if [[ "$NO_CACHE" == true ]]; then
  BUILD_ARGS+=(--no-cache)
fi

docker build "${BUILD_ARGS[@]}" "$SCRIPT_DIR"

TAR_FILENAME="${IMAGE_NAME}-${IMAGE_TAG}.tar.gz"
if [[ "$BUILD_ONLY" == true ]]; then
  LOCAL_TAR="${SCRIPT_DIR}/${TAR_FILENAME}"
else
  LOCAL_TAR="/tmp/${TAR_FILENAME}"
fi

echo "==> [2/4] Saving & compressing image to ${LOCAL_TAR}..."
docker save "$FULL_IMAGE" | gzip -c > "$LOCAL_TAR"
TAR_SIZE="$(du -h "$LOCAL_TAR" | cut -f1)"
echo "    Archive created (${TAR_SIZE})."

if [[ "$BUILD_ONLY" == true ]]; then
  echo "==> Build-only complete."
  echo "    To transfer manually:"
  echo "      scp ${TAR_FILENAME} ec2-user@server:/tmp/"
  echo "      ssh ec2-user@server 'docker load -i /tmp/${TAR_FILENAME} && docker rm -f ${CONTAINER_NAME} 2>/dev/null || true && docker run -d --name ${CONTAINER_NAME} --restart unless-stopped -p ${BIND_ADDR}:${HOST_PORT}:80 ${FULL_IMAGE}'"
  exit 0
fi

REMOTE_TAR="${REMOTE_TMP_DIR}/${TAR_FILENAME}"

echo "==> [3/4] Transferring archive to ${SSH_TARGET}:${REMOTE_TAR}..."
scp "${SCP_OPTS[@]}" "$LOCAL_TAR" "${SSH_TARGET}:${REMOTE_TAR}"

echo "==> [4/4] Loading image and restarting container '${CONTAINER_NAME}' on ${SSH_TARGET}..."
ssh "${SSH_OPTS[@]}" "$SSH_TARGET" bash -s -- \
  "$REMOTE_TAR" "$FULL_IMAGE" "$LATEST_IMAGE" "$CONTAINER_NAME" "$BIND_ADDR" "$HOST_PORT" <<'REMOTE_EOF'
set -euo pipefail
REMOTE_TAR="$1"
FULL_IMAGE="$2"
LATEST_IMAGE="$3"
CONTAINER_NAME="$4"
BIND_ADDR="$5"
HOST_PORT="$6"

echo "    -> Loading Docker image from ${REMOTE_TAR}..."
docker load -i "$REMOTE_TAR"
docker tag "$FULL_IMAGE" "$LATEST_IMAGE" || true
rm -f "$REMOTE_TAR"

echo "    -> Replacing container ${CONTAINER_NAME}..."
docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

docker run -d \
  --name "$CONTAINER_NAME" \
  --restart unless-stopped \
  -p "${BIND_ADDR}:${HOST_PORT}:80" \
  "$FULL_IMAGE"

echo "    -> Waiting for container healthcheck..."
for i in $(seq 1 15); do
  if docker exec "$CONTAINER_NAME" wget -qO- http://127.0.0.1:80/healthz >/dev/null 2>&1; then
    echo "    -> Container '${CONTAINER_NAME}' is healthy on ${BIND_ADDR}:${HOST_PORT}!"
    break
  fi
  if [[ "$i" -eq 15 ]]; then
    echo "Error: Container failed healthcheck. Recent logs:" >&2
    docker logs --tail 30 "$CONTAINER_NAME" >&2 || true
    exit 1
  fi
  sleep 1
done

docker image prune -f >/dev/null 2>&1 || true
docker ps --filter "name=^/${CONTAINER_NAME}$" --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
REMOTE_EOF

echo "==> Deployment complete! Ensure host Nginx proxies '/' to http://${BIND_ADDR}:${HOST_PORT}."
