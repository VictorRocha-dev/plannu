function run(r) {
  r.return(200, "upstream " + r.method + " " + r.uri + " body=" + (r.requestText || ""));
}
export default { run };
