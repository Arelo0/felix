import json, datetime, math, pathlib, urllib.request, sys
URL = "https://api.frankfurter.dev/v2/rate/cny/jpy"
SOURCE = "Frankfurter v2"
def validate(data, today):
    if data.get("base") != "CNY" or data.get("quote") != "JPY":
        raise ValueError("unexpected currency pair")
    r = data.get("rate")
    if isinstance(r, bool) or not isinstance(r,(int,float)) or not math.isfinite(r) or not 10 < r < 60:
        raise ValueError("invalid rate")
    date = datetime.date.fromisoformat(data["date"])
    if date > today or (today-date).days > 14:
        raise ValueError("invalid reference date")
    return {"rate":r,"date":date.isoformat(),"src":SOURCE}
def candidate(data, old, now):
    new = validate(data, now.date())
    if old.get("date","") > new["date"]:
        raise ValueError("older than last valid rate")
    if all(old.get(k)==v for k,v in new.items()):
        return None
    return {**new,"fetchedAt":now.isoformat(timespec="seconds")}
def main():
    path=pathlib.Path("live.json")
    old=json.loads(path.read_text(encoding="utf-8"))
    with urllib.request.urlopen(URL,timeout=20) as response:
        data=json.load(response)
    new=candidate(data,old,datetime.datetime.now(datetime.timezone.utc))
    if new is None:
        print("Unchanged reference rate; no commit needed.")
        return
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(new,ensure_ascii=False)+"\n",encoding="utf-8")
    tmp.replace(path)
    print(new)
if __name__=="__main__":
    main()
