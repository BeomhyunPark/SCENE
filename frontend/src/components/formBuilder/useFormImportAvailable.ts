import { useQuery } from "@tanstack/react-query";
import { getFormImportAvailable } from "../../api/formImport";
import { queryKeys } from "../../api/queryKeys";

/** False while the server has no AI key: 쓰던 구글 폼 옮기기 is then not offered. */
export function useFormImportAvailable(): boolean {
  const available = useQuery({
    queryKey: queryKeys.formImport,
    queryFn: ({ signal }) => getFormImportAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return available.data === true;
}
