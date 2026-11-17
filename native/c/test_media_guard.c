#include "media_guard.h"
#include <assert.h>
#include <string.h>
int main(void){
 const char *https="https://cdn.example/episode.m3u8",*http="http://cdn.example/video.mp4";
 const char *javascript="javascript:alert(1)",*data="data:video/mp4;base64,AAAA";
 assert(mi_anime_is_safe_media_url(https,strlen(https))==1);
 assert(mi_anime_is_safe_media_url(http,strlen(http))==1);
 assert(mi_anime_is_safe_media_url(javascript,strlen(javascript))==0);
 assert(mi_anime_is_safe_media_url(data,strlen(data))==0);
 assert(mi_anime_is_safe_media_url(NULL,0)==0);
 return 0;
}
