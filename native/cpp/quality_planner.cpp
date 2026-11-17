#include "quality_planner.hpp"
#include <algorithm>
namespace mianime {
Rendition choose_rendition(const std::vector<Rendition>& choices,std::uint64_t bandwidth_bps,std::uint32_t safety_percent){
 if(choices.empty())return {0,0,0};
 const auto budget=bandwidth_bps*std::min<std::uint32_t>(safety_percent,100)/100;
 Rendition selected=*std::min_element(choices.begin(),choices.end(),[](const Rendition&a,const Rendition&b){return a.bitrate<b.bitrate;});
 for(const auto&choice:choices)if(choice.bitrate<=budget&&(choice.height>selected.height||(choice.height==selected.height&&choice.bitrate>selected.bitrate)))selected=choice;
 return selected;
}
}
