// Mi Anime deployment contract checker. Runs in CI, not as a production API server.
package main
import("encoding/json";"fmt";"os";"strings")
type Assets struct{Directory string `json:"directory"`;Binding string `json:"binding"`;RunWorkerFirst []string `json:"run_worker_first"`;NotFoundHandling string `json:"not_found_handling"`}
type Wrangler struct{Name string `json:"name"`;Main string `json:"main"`;Assets Assets `json:"assets"`}
func main(){
 raw,err:=os.ReadFile("../../../wrangler.jsonc");must(err);var cfg Wrangler;must(json.Unmarshal(raw,&cfg))
 if cfg.Name!="mi-anime"||cfg.Main!="./cloudflare/worker.js"{fail("Worker identity or entry point changed")}
 if cfg.Assets.Binding!="ASSETS"||cfg.Assets.Directory!="./"||cfg.Assets.NotFoundHandling!="single-page-application"{fail("Static asset binding or SPA fallback is misconfigured")}
 apiFirst:=false;for _,route:=range cfg.Assets.RunWorkerFirst{if route=="/api/*"{apiFirst=true}}
 if !apiFirst{fail("API routes must execute through Worker before static assets")}
 worker,err:=os.ReadFile("../../../" + cfg.Main);must(err);if !strings.Contains(string(worker),"env.ASSETS.fetch(request)"){fail("Worker no longer forwards static requests to ASSETS")}
 fmt.Println("Go deployment contract check: OK")
}
func must(err error){if err!=nil{fail(err.Error())}}
func fail(message string){fmt.Fprintln(os.Stderr,"Mi Anime Go contract check:",message);os.Exit(1)}
