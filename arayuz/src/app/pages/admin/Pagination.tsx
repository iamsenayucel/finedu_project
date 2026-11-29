import type { Dispatch, SetStateAction } from "react";
import { Button } from "../../components/Button";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  page: number;
  totalPages: number;
  setPage: Dispatch<SetStateAction<number>>;
}

// Admin tablolarının alt bilgisi: "Sayfa X / Y" + önceki/sonraki.
export function Pagination({ page, totalPages, setPage }: PaginationProps) {
  return (
    <div className="flex items-center justify-between px-6 py-4 border-t border-border">
      <span className="text-xs text-muted-foreground">Sayfa {page} / {totalPages}</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
