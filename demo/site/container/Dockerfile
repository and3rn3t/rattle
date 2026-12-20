# The AnTT checker behind the playground and the game. Build it from the context that prepare.sh assembles:
#   demo/site/container/prepare.sh && docker build demo/site/container/context
# It has to run where AnTT was built for: x86-64 with AVX2, glibc 2.39 (Ubuntu 24.04).
FROM ubuntu:24.04

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3-minimal libpython3-stdlib \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --no-create-home checker

# The same layout as the repository, so that the project files' relative mounts work.
COPY antt/bin/ /app/antt/bin/
COPY antt/lib/ /app/antt/lib/
COPY demo/exercises/ /app/demo/exercises/
COPY demo/game/ /app/demo/game/
COPY server.py /app/server.py

# Check the solutions and the game's rounds once, which fills the cache with the standard
# library, so that a check only elaborates the one file it is sent. The cache stays
# read-only: each check works on its own copy.
# The exercises' and the rounds' own entries go: those are the files that a check writes.
RUN ANTT_CACHE_DIR=/app/cache /app/antt/bin/antt check /app/demo/exercises/solutions \
 && python3 /app/server.py --warm \
 && find /app/cache \( -name 'exercises.*' -o -name 'game.*' \) -delete \
 && chmod -R a-w /app/cache /app/antt /app/demo \
 && mkdir /app/runs && chown checker /app/runs

USER checker
EXPOSE 8080
CMD ["python3", "/app/server.py"]
