"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, Search, SlidersHorizontal, Star, X } from "lucide-react";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Currency } from "@/lib/fx";
import {
  CARD_STORAGE_KEY, MAX_CARDS, appendCards, defaultCards, findCards, moveCard,
  restoreCards, visibleCards, type CardSelection,
} from "@/lib/quote-cards";
import { useLanguage } from "./language-provider";
import { readLocal, writeLocal } from "./use-market";

export function useQuoteCards(base: string, currencies: Currency[]) {
  const [cards, setCards] = useState<CardSelection>(null);
  useEffect(() => {
    const read = () => setCards(restoreCards(readLocal<unknown>(CARD_STORAGE_KEY, null)));
    read();
    const sync = (event: StorageEvent) => {
      if (event.key === CARD_STORAGE_KEY || event.key === null) read();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const saveCards = (value: CardSelection) => {
    const next = restoreCards(value);
    setCards(next);
    writeLocal(CARD_STORAGE_KEY, next);
  };
  return { cards, saveCards, primaryCodes: visibleCards(cards, base, currencies) };
}

type Props = {
  base: string;
  currencies: Currency[];
  favorites: string[];
  cards: CardSelection;
  saveCards: (cards: CardSelection) => void;
};

export function QuoteCustomizer(props: Props) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="button secondary cards-trigger" disabled={!props.currencies.length}
          aria-label={t("自定义首页卡片")} title={t("自定义首页卡片")}>
          <SlidersHorizontal size={16} aria-hidden="true"/><span>{t("自定义")}</span>
        </button>
      </DialogTrigger>
      {open && <CardEditor {...props} saveCards={next => { props.saveCards(next); setOpen(false); }}/>}
    </Dialog>
  );
}

// The draft lives only as long as this dialog. Esc, clicking outside and Cancel
// discard edits, including a pending reset, without mutating saved preferences.
function CardEditor({ base, currencies, favorites, cards, saveCards }: Props) {
  const { t, name } = useLanguage();
  const [draft, setDraft] = useState(cards);
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState("");
  const [drop, setDrop] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const selection = draft ?? defaultCards(base, currencies);
  const available = new Map(currencies.map(c => [c.code, c]));
  const canSave = selection.some(code => code !== base && available.has(code));
  const full = selection.length >= MAX_CARDS;
  const withFavorites = appendCards(selection, favorites, base, currencies);
  const options = findCards(currencies, base, selection, search);
  const focusOption = (index: number) => {
    optionsRef.current?.querySelectorAll("button")[index]?.focus();
  };
  const add = (code: string, keyboard: boolean) => {
    setDraft(appendCards(selection, [code], base, currencies));
    setSearch("");
    if (keyboard) {
      if (selection.length + 1 === MAX_CARDS) saveRef.current?.focus();
      else searchRef.current?.focus();
    }
  };
  const clearDrag = () => { setDragging(""); setDrop(""); };
  return (
    <DialogContent className="cards-dialog" showCloseButton={false}>
      <DialogClose className="dialog-close" aria-label={t("关闭")}><X size={18}/></DialogClose>
      <DialogHeader>
        <DialogTitle className="dialog-title">
          <SlidersHorizontal size={19} aria-hidden="true"/>{t("自定义首页卡片")}
        </DialogTitle>
        <DialogDescription>{t("选择 1–8 种货币，拖动或用箭头排序。设置仅保存在此浏览器。")}</DialogDescription>
      </DialogHeader>
      <div className="cards-toolbar">
        <strong aria-live="polite">{t("已选 {count} / 8", { count: selection.length })}</strong>
        <button className="text-button" type="button" disabled={withFavorites.length === selection.length}
          onClick={() => { setDraft(withFavorites); setSearch(""); }}>
          <Star size={14} aria-hidden="true"/>{t("添加自选")}
        </button>
      </div>
      <ol className="cards-list">
        {selection.map((code, index) => {
          const currency = available.get(code);
          const label = code === base ? t("当前基准，暂时隐藏") :
            currency ? name(code, currency) : t("暂无报价，暂时隐藏");
          return (
            <li className="cards-item" key={code} draggable
              data-dragging={dragging === code || undefined}
              data-drop={drop === code && dragging !== code || undefined}
              onDragStart={event => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-huiguan-card", code);
                setDragging(code);
              }}
              onDragOver={event => {
                if (!dragging) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDrop(code);
              }}
              onDrop={event => {
                if (!dragging) return;
                event.preventDefault();
                setDraft(moveCard(selection, selection.indexOf(dragging), index));
                clearDrag();
              }}
              onDragEnd={clearDrag}>
              <GripVertical className="cards-grip" size={16} aria-hidden="true"/>
              <span className="cards-label"><b>{code}</b><span>{label}</span></span>
              <div className="cards-actions">
                <button className="icon-button" type="button" disabled={index === 0}
                  aria-label={t("上移 {code}", { code })} onClick={() => setDraft(moveCard(selection, index, index - 1))}>
                  <ArrowUp size={16}/>
                </button>
                <button className="icon-button" type="button" disabled={index === selection.length - 1}
                  aria-label={t("下移 {code}", { code })} onClick={() => setDraft(moveCard(selection, index, index + 1))}>
                  <ArrowDown size={16}/>
                </button>
                <button className="icon-button" type="button" aria-label={t("移除 {code}", { code })}
                  onClick={() => setDraft(selection.filter(item => item !== code))}>
                  <X size={16}/>
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {!canSave && <p className="cards-hint" role="status">{t("请至少选择一种可显示的货币。")}</p>}
      <div className="cards-search">
        <Search size={16} aria-hidden="true"/>
        <Input ref={searchRef} type="search" autoComplete="off" value={search} disabled={full}
          aria-label={t("搜索货币")} placeholder={t("搜索代码、中文或英文名称")}
          onChange={event => setSearch(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !options.length) return;
            if (!["Enter", "ArrowUp", "ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            if (event.key === "Enter") add(options[0].code, true);
            else focusOption(event.key === "ArrowUp" ? options.length - 1 : 0);
          }}/>
      </div>
      {full || !options.length ? (
        <p className="cards-hint" role="status">{full ? t("已选满 8 种，移除后可继续添加。")
          : search.trim() ? t("没有匹配的货币") : t("其余货币已全部添加。")}</p>
      ) : (
        <div className="cards-options" ref={optionsRef}>
          {options.map((currency, index) => (
            <button type="button" className="cards-option" key={currency.code}
              aria-label={t("添加 {code}", { code: currency.code })} tabIndex={index === 0 ? 0 : -1}
              onClick={event => add(currency.code, event.detail === 0)}
              onKeyDown={event => {
                // Keep a single Tab stop even when the provider lists hundreds of currencies.
                if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                if (event.key === "Home") focusOption(0);
                else if (event.key === "End") focusOption(options.length - 1);
                else if (event.key === "ArrowUp" && index === 0) searchRef.current?.focus();
                else focusOption(index + (event.key === "ArrowUp" ? -1 : 1));
              }}>
              <b>{currency.code}</b><span>{name(currency.code, currency)}</span><Plus size={16}/>
            </button>
          ))}
        </div>
      )}
      <div className="cards-footer">
        <button className="text-button" type="button" onClick={() => { setDraft(null); setSearch(""); }}>
          {t("恢复默认")}
        </button>
        <DialogClose className="button secondary">{t("取消")}</DialogClose>
        <button className="button primary" ref={saveRef} type="button" disabled={!canSave} onClick={() => saveCards(draft)}>
          {t("保存")}
        </button>
      </div>
    </DialogContent>
  );
}
