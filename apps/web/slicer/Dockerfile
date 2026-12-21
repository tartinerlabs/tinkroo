FROM ubuntu:24.04 AS extract
ARG ORCA_VERSION=2.5.4
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git && rm -rf /var/lib/apt/lists/*
WORKDIR /tmp
# The official release, unchanged: extracted so it runs without FUSE.
RUN curl -fsSL -o orca.AppImage \
      "https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v${ORCA_VERSION}/OrcaSlicer_Linux_AppImage_Ubuntu2404_V${ORCA_VERSION}.AppImage" \
 && chmod +x orca.AppImage \
 && ./orca.AppImage --appimage-extract >/dev/null \
 && mv squashfs-root /opt/orcaslicer
# The release ships its printer presets packed; the CLI reads the plain JSON
# presets from the same tag.
RUN git clone -q --depth 1 --filter=blob:none --sparse -b "v${ORCA_VERSION}" https://github.com/OrcaSlicer/OrcaSlicer.git src \
 && cd src && git sparse-checkout set --no-cone '/resources/profiles/BBL.json' '/resources/profiles/BBL/**' \
 && mkdir -p /opt/orca-profiles && cp -R resources/profiles/BBL resources/profiles/BBL.json /opt/orca-profiles/

FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates locales xvfb xauth \
      libgtk-3-0t64 libwebkit2gtk-4.1-0 libsecret-1-0 \
      libgl1 libegl1 libglu1-mesa libosmesa6 \
      libgstreamer1.0-0 libgstreamer-plugins-base1.0-0 \
 && locale-gen en_US.UTF-8 \
 && rm -rf /var/lib/apt/lists/*
ENV LANG=en_US.UTF-8
COPY --from=extract /opt/orcaslicer /opt/orcaslicer
COPY --from=extract /opt/orca-profiles /opt/orca-profiles
RUN ln -s /opt/orcaslicer/AppRun /usr/local/bin/orca-slicer
