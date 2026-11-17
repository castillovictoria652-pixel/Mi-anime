#include "quality_planner.hpp"
#include <cassert>
#include <vector>
int main(){
 const std::vector<mianime::Rendition> streams{{640,360,600000},{1280,720,1800000},{1920,1080,4200000}};
 assert(mianime::choose_rendition(streams,1500000).height==360);
 assert(mianime::choose_rendition(streams,6000000).height==1080);
 assert(mianime::choose_rendition(streams,2500000,70).height==720);
 assert(mianime::choose_rendition({},1000000).height==0);
 return 0;
}
