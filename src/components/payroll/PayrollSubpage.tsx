import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { AppLayout } from "../layout/AppLayout";

export function PayrollSubpage({
  title,
  breadcrumbs,
  backTo,
  backLabel,
  children,
}: {
  title: string;
  breadcrumbs: { label: string; href?: string }[];
  backTo: string;
  backLabel: string;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();

  return (
    <AppLayout title={title} breadcrumbs={breadcrumbs}>
      <div className="space-y-5 pb-16 sm:pb-0">
        <button
          type="button"
          onClick={() => navigate(backTo)}
          className="inline-flex items-center gap-2 text-[12px] font-bold text-[#63716E] hover:text-[#0E4D41] transition-colors cursor-pointer"
        >
          <span className="h-8 w-8 rounded-lg bg-white border border-[#E5E6E6] flex items-center justify-center text-[#203430] hover:bg-[#F7F7F7]">
            <ArrowLeft className="h-4 w-4" />
          </span>
          {backLabel}
        </button>
        {children}
      </div>
    </AppLayout>
  );
}

export function PayrollMissingState({
  title,
  detail,
}: {
  title: string;
  detail: string;
}) {
  return (
    <div className="bg-white rounded-[16px] p-6 border border-[#EBECEB] shadow-2xs">
      <h2 className="text-[16px] font-bold text-[#203430]">{title}</h2>
      <p className="text-[12px] text-[#63716E] mt-1">{detail}</p>
    </div>
  );
}
