"use client";
import { useEffect } from "react";
import { viewUrl } from "../../../src/features/research-workbench/views";

export default function LegacyLab() {
  useEffect(() => {
    const hash = location.hash.slice(1);
    location.replace(viewUrl(/^([1-9]|1[0-2])$/.test(hash) ? Number(hash) - 1 : 0));
  }, []);
  return <a href={viewUrl(0)}>前往研究工作台</a>;
}
