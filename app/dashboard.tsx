"use client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowDownUp, CodeXml, ChevronDown, Globe2, RefreshCw, Search, Star, Bell, Clock3, ChevronRight, Info, Check, ChartNoAxesCombined, Download } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Toaster, toast } from "sonner";
import { CurrencySelect, Coin, Sparkline, Notice, PeriodSelect } from "./fx-components";
import Converter from "./converter";
import { LoadBoundary } from "./load-boundary";
import { LanguageSwitch, useLanguage } from "./language-provider";
import { ThemeSwitch, useResolvedTheme } from "./theme";
import { QuoteCustomizer, useQuoteCards } from "./quote-customizer";
import { MobileNavigation } from "./mobile-navigation";
import "./personalization.css";
import { readLocal, writeLocal, requestJson, useSnapshot, useHistory, usePair, useAlerts, useQuoteClock } from "./use-market";
import { COMMON, formatRate, isOlderQuote, HOUR_MS, convertAmount, type PairRate, type RateAlert } from "@/lib/fx";
import { ratesCsv, historyCsv } from "@/lib/fx-export";
import { filterQuotes } from "@/lib/market-view";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { downloadCsv } from "./export-csv";
import { QUERY_STORAGE_KEY, readSharedQuery, restoreQuery, shareQueryUrl, type QueryState } from "@/lib/query-state";
import type { ConversionInputs } from "@/lib/conversion";

const RateChart = lazy(() => import("./rate-chart"));
const RateAlerts = lazy(() => import("./rate-alerts"));

type ModelTool = { name:string; description:string; title:string; inputSchema:object; annotations:{readOnlyHint:boolean;untrustedContentHint:boolean}; execute:(input:unknown)=>unknown|Promise<unknown> };
type ModelContext = { registerTool:(tool:ModelTool,options:{signal:AbortSignal})=>void|Promise<void> };
const changeClass = (value:number|null)=>value===null||Math.abs(value)<.00001?"muted":value>0?"positive":"negative";

export default function Dashboard() {
  const { locale, t, name, quoteTime, change, errorText } = useLanguage();
  const theme = useResolvedTheme();
  const now = useQuoteClock();
  const [ready,setReady]=useState(false),[base,setBase]=useState("CNY"),[selected,setSelected]=useState("USD");
  const [favorites,setFavorites]=useState<string[]>(["USD","EUR","JPY","GBP"]),[tab,setTab]=useState("common"),[query,setQuery]=useState(""),[sort,setSort]=useState("default"),[limit,setLimit]=useState(12);
  const [auto,setAuto]=useState(true),[tick,setTick]=useState(0),[days,setDays]=useState(30),[alertsOpen,setAlertsOpen]=useState(false);
  const [from,setFrom]=useState("USD"),[to,setTo]=useState("CNY"),[amount,setAmount]=useState("1000");
  const [costs, setCosts] = useState<Omit<ConversionInputs, "amount">>({ mode: "send", feePercent: "0", fixedFee: "0", spreadPercent: "0" });
  const historyRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const prefs=readLocal<Record<string,unknown>>("huiguan.preferences",{});
    if(prefs && typeof prefs==="object") {
      if(typeof prefs.base==="string" && /^[A-Z]{3}$/.test(prefs.base)){setBase(prefs.base);setTo(prefs.base);setSelected(prefs.base==="USD"?"EUR":"USD");}
      if(Array.isArray(prefs.favorites))setFavorites(prefs.favorites.filter((v):v is string=>typeof v==="string"&&/^[A-Z]{3}$/.test(v)).slice(0,200));
      if(typeof prefs.auto==="boolean")setAuto(prefs.auto);
    }
    const fallback = restoreQuery({ base: prefs?.base, to: prefs?.base });
    const saved = readLocal<unknown>(QUERY_STORAGE_KEY, null);
    const apply = (query: QueryState) => {
      setBase(query.base); setSelected(query.selected); setDays(query.days); setFrom(query.from); setTo(query.to); setAmount(query.amount);
      setCosts({ mode: query.mode, feePercent: query.feePercent, fixedFee: query.fixedFee, spreadPercent: query.spreadPercent });
    };
    apply(readSharedQuery(window.location.hash)?.query ?? restoreQuery(saved, fallback));
    const onHash = () => { const shared = readSharedQuery(window.location.hash); if (shared) { apply(shared.query); setTick(value => value + 1); } };
    window.addEventListener("hashchange", onHash);
    setReady(true);
    return () => window.removeEventListener("hashchange", onHash);
  },[]);
  useEffect(()=>{if(ready)writeLocal("huiguan.preferences",{base,favorites,auto});},[ready,base,favorites,auto]);
  useEffect(() => { if (ready) writeLocal(QUERY_STORAGE_KEY, { base, selected, days, from, to, amount, ...costs }); }, [ready, base, selected, days, from, to, amount, costs]);
  const updateConversion = (value: Partial<ConversionInputs>) => {
    if (value.amount !== undefined) setAmount(value.amount);
    const { amount: _amount, ...rest } = value;
    if (Object.keys(rest).length) setCosts(previous => ({ ...previous, ...rest }));
  };
  const share = () => shareQueryUrl(window.location.href, { base, selected, days, from, to, amount, ...costs }, locale);

  const market=useSnapshot(base,tick,ready),history=useHistory(selected,base,days,tick,ready),conversion=usePair(from,to,tick,ready),alertState=useAlerts(tick,ready);
  const data=market.data,currencies=data?.currencies || [];
  const hourly=data?.frequency==="hourly", comparisonLabel=hourly?t("较前日末（UTC）"):t("较上次发布");
  const nextUpdateAt=data?.nextUpdateAt;
  useEffect(()=>{
    if(!auto || !ready)return;
    const refresh=()=>{if(document.visibilityState==="visible")setTick(n=>n+1);};
    const due=Date.parse(nextUpdateAt || "");
    const delay=Number.isFinite(due)&&due>Date.now()?due-Date.now()+1000:market.error?300000:HOUR_MS;
    const timer=setTimeout(refresh,delay);
    document.addEventListener("visibilitychange",refresh);window.addEventListener("online",refresh);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",refresh);window.removeEventListener("online",refresh);};
  },[auto,ready,nextUpdateAt,tick,market.error]);
  const quotes=useMemo(()=>[...(data?.quotes || [])].sort((a,b)=>(COMMON.indexOf(a.code)<0?999:COMMON.indexOf(a.code))-(COMMON.indexOf(b.code)<0?999:COMMON.indexOf(b.code))||a.code.localeCompare(b.code)),[data]);
  const current=quotes.find(q=>q.code===selected);
  const filtered=useMemo(()=>filterQuotes(quotes,tab,favorites,query,sort),[quotes,tab,favorites,query,sort]);
  const staleQuotes = now === undefined ? [] : quotes.filter(q => isOlderQuote(q.date, now));
  const frequencyLabel = data ? t(hourly ? "小时参考汇率" : "每日参考汇率") : t(market.error ? "暂时无法获取报价" : "正在获取报价");
  const updateLabel = t(hourly ? "每小时自动更新" : "每小时检查更新");
  const exportRates=()=>{if(data&&filtered.length){downloadCsv(`huiguan-rates-${base}-${new Date().toISOString().slice(0,10)}.csv`,ratesCsv(data,filtered,Date.now(),locale));toast.success(t("已导出 {count} 种货币",{count:filtered.length}),{description:t("包含当前筛选的全部结果、原始报价时间及数据来源。")});}};
  const exportHistory=()=>{if(history.data?.points.length){downloadCsv(`huiguan-history-${selected}-${base}-${days}d.csv`,historyCsv(history.data,Date.now(),locale));toast.success(t("已导出 {count} 个报价日",{count:history.data.points.length}));}};
  const { primaryCodes, cards, saveCards } = useQuoteCards(base, quotes);
  const activeCount=alertState.alerts.filter(a=>!a.triggeredAt).length;
  const latestDate=quotes.reduce((d,q)=>q.date>d?q.date:d,"");
  const toggleFavorite=(code:string)=>setFavorites(values=>values.includes(code)?values.filter(v=>v!==code):[...values,code]);
  const setGlobalBase=(value:string)=>{setBase(value);if(selected===value)setSelected(value==="USD"?"EUR":"USD");setLimit(12);};
  const selectChart=(code:string,scroll=false)=>{setSelected(code);if(scroll)historyRef.current?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});};
  const refresh=()=>setTick(n=>n+1);
  const addAlert=(alert:RateAlert)=>{alertState.setAlerts(old=>[alert,...old]);toast.success(t("提醒已保存到本机"),{description:t("满足条件时会在页面中提示，触发一次后停止。")});};
  const toolState=useRef({data,from,to,amount,setPair:conversion.setPair});toolState.current={data,from,to,amount,setPair:conversion.setPair};

  useEffect(()=>{
    const context=(document as Document & {modelContext?:ModelContext}).modelContext;
    if(!context?.registerTool)return;
    const lifecycle=new AbortController();
    const register=(tool:ModelTool)=>{try{void Promise.resolve(context.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}};
    register({name:"read_exchange_rates",title:t("读取当前汇率"),description:t("读取看板当前基准货币的参考汇率、实际更新频率、报价时间和来源。数据可能过期，不是银行成交价。"),inputSchema:{type:"object",properties:{codes:{type:"array",items:{type:"string"},maxItems:20}},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute(input){const args=input as {codes?:unknown};if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>k!=="codes")||args.codes!==undefined&&(!Array.isArray(args.codes)||args.codes.length>20||!args.codes.every(c=>typeof c==="string"&&/^[A-Z]{3}$/.test(c))))throw new Error(t("codes 必须为至多 20 个货币代码。"));const snapshot=toolState.current.data;if(!snapshot)throw new Error(t("当前没有可用报价。"));const codes=args.codes as string[]|undefined;return{base:snapshot.base,frequency:snapshot.frequency,source:snapshot.source,fetchedAt:snapshot.fetchedAt,nextUpdateAt:snapshot.nextUpdateAt,quotes:snapshot.quotes.filter(q=>!codes||codes.includes(q.code)).map(({code,rate,date})=>({code,rate,date,older:isOlderQuote(date)}))};}});
    register({name:"convert_currency",title:t("换算货币"),description:t("设置页面换算器的金额与货币对，使用当前可用的参考汇率计算并更新页面，返回实际频率和报价时间。"),inputSchema:{type:"object",properties:{from:{type:"string",pattern:"^[A-Z]{3}$"},to:{type:"string",pattern:"^[A-Z]{3}$"},amount:{type:"number",minimum:0}},required:["from","to","amount"],additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:true},async execute(input){const args=input as {from:string;to:string;amount:number};if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!["from","to","amount"].includes(k))||typeof args.from!=="string"||typeof args.to!=="string"||!/^[A-Z]{3}$/.test(args.from)||!/^[A-Z]{3}$/.test(args.to)||typeof args.amount!=="number"||!Number.isFinite(args.amount)||args.amount<0)throw new Error(t("请提供有效的货币代码和非负金额。"));const pair=await requestJson<PairRate>(`/api/quote?from=${args.from}&to=${args.to}`,lifecycle.signal);const result=convertAmount(args.amount,pair.rate);if(result===null)throw new Error(t("换算金额超出可处理范围。"));flushSync(()=>{setFrom(args.from);setTo(args.to);setAmount(String(args.amount));setCosts({mode:"send",feePercent:"0",fixedFee:"0",spreadPercent:"0"});toolState.current.setPair(pair);});return{...pair,amount:args.amount,result,frequency:pair.frequency};}});
    return ()=>lifecycle.abort();
  },[t]);

  return <div className="app-shell"><Toaster theme={theme} richColors position="top-right" closeButton containerAriaLabel={t("通知")} toastOptions={{closeButtonAriaLabel:t("关闭通知")}}/>
    <a className="skip-link" href="#main">{t("跳转到汇率看板")}</a>
    <header className="topbar">
      <a href="/" className="brand" aria-label={t("汇观 FX 首页")}>
        <span className="brand-icon"><ArrowDownUp size={22}/></span><strong>{t("汇观")}<span>FX</span></strong>
      </a>
      <nav className="section-nav" aria-label={t("看板导航")}>
        <a href="#history">{t("历史走势")}</a>
        <a href="#converter">{t("快捷换算")}</a>
        <a href="#rates">{t("汇率列表")}</a>
        <a href="https://github.com/ggh-cioud/huiguan-fx" target="_blank" rel="noreferrer"><CodeXml size={16}/>{t("开源项目")}</a>
      </nav>
      <LanguageSwitch/>
      <ThemeSwitch/>
      <a className="icon-button mobile-source" href="https://github.com/ggh-cioud/huiguan-fx" target="_blank" rel="noreferrer" aria-label={t("开源项目")}><CodeXml size={20}/></a>
      <button className="icon-button header-bell" aria-label={t("打开汇率提醒，{count} 条待触发",{count:activeCount})} onClick={()=>setAlertsOpen(true)}>
        <Bell size={20}/>{activeCount>0&&<span className="notification-count">{activeCount}</span>}
      </button>
    </header>
    <main className="workspace" id="main">
    <div className="overview">
      <div className="overview-title">
        <h1>{t("全球汇率看板")}</h1>
        <span className="reference-badge">{frequencyLabel}</span>
      </div>
      <div className="overview-meta">
        <span><Globe2 size={15}/>{data?t("{count} 种货币",{count:quotes.length}):t("全球货币")}</span>
        {latestDate && <time dateTime={latestDate}>{t("最近报价 {time}",{time:quoteTime(latestDate)})}{hourly?t("（北京时间）"):""}</time>}
        {staleQuotes.length > 0 && <Popover>
          <PopoverTrigger asChild>
            <button className="stale-trigger">
              <Clock3 size={14}/>{t("{count} 种报价过期", {count:staleQuotes.length})}<ChevronDown size={14}/>
            </button>
          </PopoverTrigger>
          <PopoverContent className="stale-popover" collisionPadding={12} aria-label={t("过期报价")}>
            <h2>{t("过期报价")}</h2>
            <p>{t("请核对以下报价日期。过期报价不会触发提醒。")}</p>
            <ul tabIndex={0} aria-label={t("过期报价")}>
              {staleQuotes.map(q=><li key={q.code}>
                <strong>{q.code}</strong><span>{name(q.code,q)}</span>
                <time dateTime={q.date}>{quoteTime(q.date)}{hourly?" UTC+8":""}</time>
              </li>)}
            </ul>
            <button className="button secondary" onClick={refresh} disabled={market.loading}><RefreshCw size={15}/>{t("检查更新")}</button>
          </PopoverContent>
        </Popover>}
      </div>
      <div className="base-control">
        <span>{t("基准货币")}</span>
        <CurrencySelect value={base} onChange={setGlobalBase} currencies={currencies} label={t("基准货币")}/>
      </div>
      <div className="heading-actions">
        <QuoteCustomizer base={base} currencies={quotes} favorites={favorites} cards={cards} saveCards={saveCards}/>
        <button className="button primary refresh-button" disabled={market.loading} onClick={refresh} aria-label={t("刷新汇率数据")}>
          <RefreshCw className={market.loading?"spin":""} size={16}/>{market.loading?t("正在更新"):t("刷新数据")}
        </button>
      </div>
    </div>
    {market.error&&<div className="connection-banner" role="alert"><Info size={16}/><span>{errorText(market.error)}{data?t(" 当前显示上次保存的报价，请核对时间。"):""}</span><button onClick={refresh}>{t("重新连接")}</button></div>}
    <section className="quote-grid" data-count={primaryCodes.length} aria-label={t("主要汇率")}>
      {primaryCodes.map(code=>{
        const quote = quotes.find(q=>q.code===code);
        const stale = quote && isOlderQuote(quote.date,now);
        return <button className={selected===code?"quote-card selected-card":"quote-card"} key={code}
          onClick={()=>selectChart(code,matchMedia("(max-width: 820px)").matches)} aria-label={t("查看 {from} 兑 {to} 历史走势",{from:code,to:base})} aria-pressed={selected===code}>
          <div className="quote-card-label">
            <Coin code={code}/><div><strong>{code} / {base}</strong><span title={name(code, quote)}>{name(code, quote)}</span></div>
            {selected===code && <Check size={16} aria-hidden="true"/>}
          </div>
          <div className="quote-value">{quote?formatRate(quote.rate):"—"}</div>
          <div className="quote-card-bottom">
            <div className={changeClass(quote?.change??null)}>{quote?change(quote.change):t("等待报价")}
              {quote && <span className="quote-caption">{comparisonLabel}</span>}
            </div>
            {quote && quote.points.length > 1 && <div className="card-trend"><Sparkline points={quote.points}/><span>{t("近 7 日日线")}</span></div>}
          </div>
          {quote && (stale || quote.date!==latestDate) && <span className={stale?"card-date warning-text":"card-date"}>
            {quoteTime(quote.date)}{stale && " · "+t("报价过期")}
          </span>}
        </button>;
      })}
    </section>
    <div className="analysis-grid"><section className="panel history-panel" ref={historyRef} id="history"><div className="panel-heading history-heading"><div><h2><ChartNoAxesCombined size={18}/>{t("历史日线")}</h2><p>{t("1 {from} 可兑换的 {to} 数量 · Frankfurter",{from:selected,to:base})}</p></div><div className="history-tools"><button className="icon-button export-history" onClick={exportHistory} disabled={history.loading||!history.data?.points.length} aria-label={t("导出历史日线 CSV")} title={t("导出历史日线 CSV")}><Download size={18}/></button><CurrencySelect value={selected} onChange={setSelected} currencies={currencies} exclude={[base]} label={t("走势货币")}/></div></div><div className="history-summary"><div><span className="quote-caption">{t(hourly?"当前小时报价":"当前每日报价")}</span><strong className="history-price mono">{current?formatRate(current.rate):"—"}<small>{base}</small></strong><span className={changeClass(current?.change??null)}>{current?change(current.change):t("等待报价")}<span className="quote-caption">{comparisonLabel}</span></span></div><PeriodSelect days={days} onChange={setDays}/></div>{history.loading ? <Notice loading title={t("正在获取历史走势")} detail={`${selected} / ${base}`}/> : history.error ? <Notice title={t("历史走势暂不可用")} detail={errorText(history.error)} retry={refresh}/> : <LoadBoundary fallback={<Notice title={t("图表未能加载")} detail={t("当前报价仍可使用，请刷新页面重试。")} retry={()=>window.location.reload()}/>} ><Suspense fallback={<div className="history-chart chart-skeleton" aria-busy="true"/>}><RateChart points={history.data?.points||[]} quote={selected} base={base} loading={history.loading} error={history.error} retry={refresh}/></Suspense></LoadBoundary>}<div className="chart-footnote"><Clock3 size={13}/><span>{history.data?.points.length?`${history.data.points[0].date} — ${history.data.points.at(-1)!.date} · ${t("每日参考数据")}` : t("历史记录按报价日展示")}</span>{hourly && <span>{t("日线与当前小时报价来源不同，数值可能存在差异")}</span>}</div></section>
    <aside className="utility-column"><Converter from={from} to={to} input={{amount,...costs}} pair={conversion.pair} error={conversion.error} currencies={currencies} setFrom={setFrom} setTo={setTo} update={updateConversion} swap={()=>{setFrom(to);setTo(from);}} share={share} now={now}/><button className="alert-shortcut" onClick={()=>setAlertsOpen(true)}><span className="alert-shortcut-icon"><Bell size={19}/></span><span><strong>{t("不错过目标汇率")}</strong><small>{activeCount?t("{count} 条提醒等待触发",{count:activeCount}):t("设置本机到价提醒")}</small></span><ChevronRight size={17}/></button></aside></div>
    <section className="panel rates-panel" id="rates"><Tabs value={tab} onValueChange={v=>{setTab(v);setLimit(12);}}><div className="panel-heading rates-heading"><TabsList className="market-tabs" variant="line" aria-label={t("汇率列表范围")}><TabsTrigger value="common">{t("常用货币")}</TabsTrigger><TabsTrigger value="all">{t("全部货币")}<span>{quotes.length||"—"}</span></TabsTrigger><TabsTrigger value="favorites"><Star size={14}/>{t("我的自选")}<span>{favorites.filter(c=>c!==base).length}</span></TabsTrigger></TabsList><div className="table-controls"><button className="button secondary export-rates" onClick={exportRates} disabled={!data||!filtered.length||market.loading} aria-label={t("导出当前筛选的汇率 CSV")}><Download size={16}/><span>{t("导出 CSV")}</span></button><div className="search-box"><Search size={16}/><Input aria-label={t("搜索货币")} placeholder={t("搜索货币名称或代码")} value={query} onChange={e=>{setQuery(e.target.value);setLimit(12);if(e.target.value.trim()&&tab==="common")setTab("all");}}/></div><Select value={sort} onValueChange={setSort}><SelectTrigger aria-label={t("汇率排序")} className="sort-select"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="default">{t("默认排序")}</SelectItem><SelectItem value="rate-desc">{t("汇率从高到低")}</SelectItem><SelectItem value="rate-asc">{t("汇率从低到高")}</SelectItem><SelectItem value="change">{t("涨幅从高到低")}</SelectItem></SelectContent></Select></div></div><TabsContent value={tab} className="rates-content">
    {!data?(market.loading?<Notice loading title={t("正在连接汇率数据源")} detail={t("获取最新可用的参考报价")}/>:<Notice title={t("暂时无法获取报价")} detail={errorText(market.error) || t("请检查网络连接，稍后重试。")} retry={refresh}/>):!filtered.length?<div className="empty-state"><Search size={24}/><h3>{query?t("没有找到匹配的货币"):tab==="favorites"?t("还没有自选货币"):t("暂无可用报价")}</h3><p>{tab==="favorites"?t("点击货币旁的星标，把关注的汇率放在一起。"):tab==="common"?t("试试切换到全部货币，或搜索 USD、日元等关键词。"):t("换个名称或货币代码试试。")}</p>{(query||tab!=="all")&&<button className="button secondary" onClick={()=>{setQuery("");setTab("all");}}>{t("查看全部货币")}</button>}</div>:<><Table><TableHeader><TableRow><TableHead className="currency-col">{t("货币")}</TableHead><TableHead className="numeric">{t("汇率 / {base}",{base})}</TableHead><TableHead className="numeric">{comparisonLabel}</TableHead><TableHead className="numeric desktop-col">{t("近 7 日日线")}</TableHead><TableHead className="numeric desktop-col">{t(hourly?"报价时间（北京）":"报价日期")}</TableHead><TableHead className="numeric desktop-col"><span className="sr-only">{t("查看走势")}</span></TableHead></TableRow></TableHeader><TableBody>{filtered.slice(0,limit).map(q=><TableRow key={q.code} className={selected===q.code?"selected-row":""}><TableCell><div className="currency-cell"><button className={`icon-button star-button ${favorites.includes(q.code)?"starred":""}`} onClick={()=>toggleFavorite(q.code)} aria-label={t(favorites.includes(q.code)?"取消{name}自选":"添加{name}自选",{name:name(q.code,q)})} aria-pressed={favorites.includes(q.code)}><Star size={16} fill={favorites.includes(q.code)?"currentColor":"none"}/></button><Coin code={q.code} small/><button className="currency-name" onClick={()=>selectChart(q.code,true)}><strong>{q.code}</strong><span>{name(q.code,q)}</span></button></div></TableCell><TableCell className="numeric mono">{formatRate(q.rate)}<span className="mobile-date">{quoteTime(q.date)}{isOlderQuote(q.date,now)&&` · ${t("较早")}`}</span></TableCell><TableCell className={`numeric ${changeClass(q.change)}`}>{change(q.change)}<span className="comparison-date">{q.previousDate?t("对比 {time}",{time:quoteTime(q.previousDate)}):t("缺少历史报价")}</span></TableCell><TableCell className="numeric desktop-col"><Sparkline points={q.points}/></TableCell><TableCell className="numeric muted desktop-col">{quoteTime(q.date)}{isOlderQuote(q.date,now)&&<span className="older-badge">{t("报价过期")}</span>}</TableCell><TableCell className="numeric desktop-col"><button className="icon-button" aria-label={t("查看 {from} 兑 {to} 历史走势",{from:q.code,to:base})} onClick={()=>selectChart(q.code,true)}><ChevronRight size={16}/></button></TableCell></TableRow>)}</TableBody></Table><div className="table-bottom"><span>{t("显示 {shown} / {total} 种货币 · 1 单位外币兑换 {base}",{shown:Math.min(limit,filtered.length),total:filtered.length,base})}</span>{limit<filtered.length&&<button className="text-button" onClick={()=>setLimit(v=>v+20)}>{t("显示更多")}<ChevronRight size={14}/></button>}<span className="local-saved"><Check size={13}/>{t("自选保存在本机")}</span></div></>}
    </TabsContent></Tabs></section>
    {market.detailsLoading&&<p className="details-progress" role="status">{t("当前报价已显示，正在补充历史对比…")}</p>}{market.detailsError&&<p className="details-progress warning-text" role="status">{errorText(market.detailsError)}</p>}
    <MobileNavigation watching={tab==="favorites"} alertCount={activeCount} alertsOpen={alertsOpen}
      onWatchlist={()=>{setTab("favorites");setQuery("");setLimit(12);}}
      onAlerts={()=>setAlertsOpen(true)}/>
    <div className="data-status"><div><Clock3 size={14}/><span>{data?`${market.cached?t("本机保存"):t("最近获取")} ${quoteTime(data.fetchedAt)+t("（北京时间）")}`:t("等待连接")}</span>{hourly&&auto&&nextUpdateAt&&<span>{t("下次检查 {time}（北京）",{time:quoteTime(nextUpdateAt)})}</span>}{data&&!market.detailsLoading&&!market.detailsError&&!data.historyAvailable&&<span className="warning-text">{t("部分历史对比暂不可用")}</span>}</div><label className="auto-refresh"><Switch checked={auto} onCheckedChange={setAuto} aria-label={updateLabel}/><span>{auto?updateLabel:t("自动更新已暂停")}</span></label></div>
    <footer><span>{t("汇观")} FX<span className="footer-divider">/</span>{t("看见货币的每一次变化")}</span><span>{t("当前报价")}<a href={hourly?"https://openexchangerates.org/":"https://frankfurter.dev/"} target="_blank" rel="noreferrer">{hourly?"Open Exchange Rates":"Frankfurter"}</a> · {t("参考价，非银行成交价")}</span><a className="feedback-link" href="https://github.com/ggh-cioud/huiguan-fx/issues/new/choose" target="_blank" rel="noreferrer">{t("反馈问题")}</a></footer>
    <details className="data-disclosure">
      <summary><Info size={14}/>{t("数据说明")}</summary>
      {data && <p>{hourly
        ? t("小时参考汇率来自 Open Exchange Rates，报价时间按北京时间显示。涨跌幅与前一个 UTC 日末比较。超过 2 小时、时间无效或明显超前的报价不会触发提醒。")
        : t("每日参考汇率来自 Frankfurter。涨跌幅与上次发布的报价比较，不同货币的报价日期可能不同。超过 4 天的报价不会触发提醒。")}</p>}
      <p>{t("历史走势来自 Frankfurter。参考汇率不含银行点差和手续费。自选和提醒保存在当前浏览器，关闭页面后不检查提醒。")}</p>
    </details>
    <a className="compact-source" href="https://github.com/ggh-cioud/huiguan-fx" target="_blank" rel="noreferrer"><CodeXml size={16}/>{t("开源项目")}</a>
    </main>{alertsOpen&&<LoadBoundary fallback={<div className="alerts-loading" role="alert"><strong>{t("提醒未能加载")}</strong><p>{t("当前报价仍可使用，请刷新页面重试。")}</p><button className="button secondary" onClick={()=>setAlertsOpen(false)}>{t("关闭")}</button><button className="button secondary" onClick={()=>window.location.reload()}>{t("刷新页面重试")}</button></div>}><Suspense fallback={<div className="alerts-loading" role="status">{t("正在加载提醒…")}</div>}><RateAlerts key={alertsOpen?`${selected}-${base}-open`:"closed"} open={alertsOpen} setOpen={setAlertsOpen} initialFrom={selected} initialTo={base} currencies={currencies} alerts={alertState.alerts} add={addAlert} remove={id=>alertState.setAlerts(old=>old.filter(a=>a.id!==id))} status={alertState.status}/></Suspense></LoadBoundary>}
  </div>;
}
