FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates xvfb xdotool imagemagick dbus-x11 libgtk-3-0 libnss3 libxss1 libasound2 libgbm1 libatk-bridge2.0-0 python3-xlib tesseract-ocr && rm -rf /var/lib/apt/lists/*
RUN curl --fail --location --output /tmp/opencode.deb https://opencode.ai/files/bin/2.4.1/opencode-desktop-linux-arm64.deb
RUN echo "6dafc478525be25e6b42e8391475fe61e4335059c70352ef8465a6e777ad274d  /tmp/opencode.deb" | sha256sum --check && apt-get update && apt-get install -y /tmp/opencode.deb && rm /tmp/opencode.deb
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund && npm rebuild node-pty
COPY . .
