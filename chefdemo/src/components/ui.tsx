"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChefHat, X } from "lucide-react";
import { ServiceArea } from "@/lib/domain";
import { supportedRegions } from "@/lib/service-areas";
import { LocationSearch } from "./location-search";

export function Brand({ subtitle = "Chef / Caterer Login" }: { subtitle?: string }) {
  return (
    <div className="brand">
      <Image
        className="brand-logo"
        src="/khana-banao-logo.png"
        alt="Khana Banao"
        width={1260}
        height={427}
        priority
      />
      <small>{subtitle}</small>
    </div>
  );
}
export function Heading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
export function Empty({
  title = "Nothing here yet",
  text = "Your updates will appear here.",
}: {
  title?: string;
  text?: string;
}) {
  return (
    <div className="empty-state">
      <ChefHat size={28} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
export function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <label className={`field ${full ? "full" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
export function AreaFields({
  areas,
  region,
  location,
  onRegion,
  onLocation,
  required,
  regionLabel = "Region",
  locationLabel = "Location",
}: {
  areas: ServiceArea[];
  region: string;
  location: string;
  onRegion: (value: string) => void;
  onLocation: (value: string) => void;
  required?: boolean;
  regionLabel?: string;
  locationLabel?: string;
}) {
  const [selectedAreas, setSelectedAreas] = useState<ServiceArea[]>([]);
  const live = [...areas, ...selectedAreas].filter((a) => a.active);
  const regions = [...new Set([...supportedRegions, ...live.map((a) => a.region)])].sort();
  const locations = [...new Set([
    ...live.filter((a) => a.region === region).map((a) => a.name),
    ...(location ? [location] : []),
  ])]
    .sort((a, b) => {
      if (a === "All locations") return -1;
      if (b === "All locations") return 1;
      return a.localeCompare(b);
    });
  return (
    <>
      <Field label={regionLabel}>
        <select
          name="region"
          value={region}
          required={required}
          onChange={(e) => {
            onRegion(e.target.value);
            onLocation("");
          }}
        >
          <option value="">Select region</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </Field>
      <LocationSearch
        key={region}
        region={region}
        location={location}
        locations={locations}
        label={locationLabel}
        required={required}
        searchable={supportedRegions.some((r) => r === region)}
        onLocation={onLocation}
        onSelect={(area) => {
          setSelectedAreas((previous) => [...previous.filter((a) => a.id !== area.id), area]);
          onLocation(area.name);
        }}
      />
    </>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  // The dialog's own padding is also e.target === dialog, and so is the click
  // after a drag that ends outside a field. Only a press and release both on
  // the backdrop (outside the dialog's box) closes it.
  const outside = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  return (
    <dialog
      ref={ref}
      className="flow-modal"
      aria-label={title}
      onCancel={onClose}
      onPointerDown={(e) => {
        pressedOutside.current = e.target === e.currentTarget && outside(e);
      }}
      onClick={(e) => {
        if (pressedOutside.current && e.target === e.currentTarget && outside(e)) onClose();
        pressedOutside.current = false;
      }}
    >
      <div className="modal-top">
        <h2>{title}</h2>
        <button className="close" aria-label="Close dialog" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export type Run = (
  operation: () => Promise<unknown>,
  message: string,
) => Promise<boolean>;
