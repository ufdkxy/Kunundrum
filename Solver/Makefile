CXX ?= g++
CXXFLAGS ?= -O3 -std=c++17 -pthread -DNDEBUG -Wall -Wextra -Wpedantic
all: kunsolve
kunsolve: solver.cpp
	$(CXX) $(CXXFLAGS) -o $@ $<
# Optional portable Linux x86-64 build: statically linked and stripped (not tracked in Git).
release: solver.cpp
	$(CXX) $(CXXFLAGS) -static -s -o kunsolve-linux-x86_64 $<
# WebAssembly build (needs Emscripten: em++ on PATH). Output: wasm/build/kunsolve.js. See wasm/README.md.
wasm: solver.cpp wasm/build.js
	node wasm/build.js
clean:
	rm -f kunsolve kunsolve.exe kunsolve-linux-x86_64
