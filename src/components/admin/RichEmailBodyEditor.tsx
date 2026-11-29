"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Bold, Italic, Link2, List, ListOrdered, Redo2, Underline, Undo2 } from "lucide-react";
import { sanitizeEmailBodyHtml } from "@/lib/email-body-format";

const colors = [
  { name: "Forest green", value: "#244c2c" },
  { name: "Leaf green", value: "#315c3d" },
  { name: "Nyumba orange", value: "#f28c28" },
  { name: "Warm gold", value: "#8a7844" },
  { name: "Charcoal", value: "#46534b" },
  { name: "Alert red", value: "#c93e36" },
];
const sizes = [
  { label: "10 px", value: "1" },
  { label: "13 px", value: "2" },
  { label: "16 px", value: "3" },
  { label: "18 px", value: "4" },
  { label: "24 px", value: "5" },
  { label: "28 px", value: "6" },
  { label: "32 px", value: "7" },
];

type Props = { templateKey: string; value: string; onChange: (value: string) => void };

export default function RichEmailBodyEditor({ templateKey, value, onChange }: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<Range | null>(null);

  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = sanitizeEmailBodyHtml(value);
    selectionRef.current = null;
  }, [templateKey]);

  function rememberSelection() {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode)) {
      selectionRef.current = selection.getRangeAt(0).cloneRange();
    }
  }

  function runCommand(command: string, argument?: string) {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const selection = window.getSelection();
    if (selectionRef.current && editor.contains(selectionRef.current.startContainer)) {
      selection?.removeAllRanges();
      selection?.addRange(selectionRef.current);
    }
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand(command, false, argument);
    rememberSelection();
    onChange(editor.innerHTML);
  }

  function addLink() {
    const url = window.prompt("Paste a secure link (https://)…");
    if (!url) return;
    try {
      if (new URL(url).protocol !== "https:") throw new Error("Use an https link.");
      runCommand("createLink", url);
    } catch { window.alert("Please enter a valid https link."); }
  }

  function toolbarButton(label: string, icon: ReactNode, command: string, argument?: string) {
    return <button key={label} type="button" title={label} aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={() => runCommand(command, argument)} className="inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-[#526456] transition hover:bg-[#edf3ec] hover:text-[#244c2c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#86a08a]">{icon}</button>;
  }

  return <div className="overflow-hidden rounded-xl border border-[#d6dbd2] bg-white focus-within:border-[#6e9278] focus-within:ring-2 focus-within:ring-[#e6efe6]">
    <div aria-label="Email text formatting" className="flex flex-wrap items-center gap-1 border-b border-[#ecefe9] bg-[#fbfcfa] p-2">
      {toolbarButton("Bold", <Bold className="h-4 w-4" />, "bold")}
      {toolbarButton("Italic", <Italic className="h-4 w-4" />, "italic")}
      {toolbarButton("Underline", <Underline className="h-4 w-4" />, "underline")}
      <span className="mx-1 h-5 w-px bg-[#e1e7df]" aria-hidden="true" />
      <label className="sr-only" htmlFor={`email-font-size-${templateKey}`}>Selected text size</label>
      <select id={`email-font-size-${templateKey}`} defaultValue="3" onChange={(event) => runCommand("fontSize", event.target.value)} className="h-8 rounded-md border border-[#e1e7df] bg-white px-2 text-xs text-[#526456] focus:outline-none focus:ring-2 focus:ring-[#86a08a]">
        {sizes.map((size) => <option key={size.value} value={size.value}>{size.label}</option>)}
      </select>
      <div className="flex items-center gap-1 px-1" aria-label="Text color">
        {colors.map((color) => <button key={color.value} type="button" title={color.name} aria-label={`Set text color: ${color.name}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runCommand("foreColor", color.value)} className="h-5 w-5 rounded-full border border-black/10 transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#86a08a] focus-visible:ring-offset-1" style={{ backgroundColor: color.value }} />)}
        <label title="Choose any text color" className="relative ml-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[#d6dbd2] text-[10px] font-bold text-[#526456]">＋<input type="color" aria-label="Choose custom text color" defaultValue="#244c2c" onMouseDown={rememberSelection} onChange={(event) => runCommand("foreColor", event.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
      </div>
      <span className="mx-1 h-5 w-px bg-[#e1e7df]" aria-hidden="true" />
      <button type="button" title="Add secure link" aria-label="Add secure link" onMouseDown={(event) => event.preventDefault()} onClick={addLink} className="inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-[#526456] transition hover:bg-[#edf3ec] hover:text-[#244c2c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#86a08a]"><Link2 className="h-4 w-4" /></button>
      {toolbarButton("Bulleted list", <List className="h-4 w-4" />, "insertUnorderedList")}
      {toolbarButton("Numbered list", <ListOrdered className="h-4 w-4" />, "insertOrderedList")}
      <span className="ml-auto flex items-center">
        {toolbarButton("Undo", <Undo2 className="h-4 w-4" />, "undo")}
        {toolbarButton("Redo", <Redo2 className="h-4 w-4" />, "redo")}
      </span>
    </div>
    <div
      id="email-body-editor"
      ref={editorRef}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label="Email content"
      aria-multiline="true"
      onInput={(event) => { rememberSelection(); onChange(event.currentTarget.innerHTML); }}
      onMouseUp={rememberSelection}
      onKeyUp={rememberSelection}
      onPaste={(event) => {
        event.preventDefault();
        const plainText = event.clipboardData.getData("text/plain");
        document.execCommand("insertText", false, plainText);
        onChange(event.currentTarget.innerHTML);
      }}
      className="min-h-72 px-4 py-3 text-sm leading-7 text-[#46534b] outline-none [&_a]:text-[#315c3d] [&_a]:underline [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:ml-1 [&_p]:my-2"
    />
    <p className="border-t border-[#f0f2ee] bg-[#fbfcfa] px-3 py-2 text-[10px] leading-4 text-[#7a867c]">Select text, then apply formatting. Pasted content is added as clean text for a consistent email style.</p>
  </div>;
}
