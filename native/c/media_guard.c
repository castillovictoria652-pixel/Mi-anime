#include "media_guard.h"
#include <ctype.h>
#include <string.h>
static int starts_with_case_insensitive(const char *value,size_t length,const char *prefix){
 size_t n=strlen(prefix);if(length<n)return 0;
 for(size_t i=0;i<n;i++)if(tolower((unsigned char)value[i])!=tolower((unsigned char)prefix[i]))return 0;
 return 1;
}
int mi_anime_is_safe_media_url(const char *url,size_t length){
 if(!url||length<9||length>8192)return 0;
 return starts_with_case_insensitive(url,length,"https://")||starts_with_case_insensitive(url,length,"http://");
}
