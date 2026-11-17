#pragma once
#include <cstdint>
#include <vector>
namespace mianime {
struct Rendition{std::uint32_t width;std::uint32_t height;std::uint64_t bitrate;};
Rendition choose_rendition(const std::vector<Rendition>& choices,std::uint64_t bandwidth_bps,std::uint32_t safety_percent=80);
}
