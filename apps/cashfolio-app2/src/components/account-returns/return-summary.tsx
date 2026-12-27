import { useTranslation } from "react-i18next";
import {
  Alert,
  Button,
  Card,
  Group,
  Loader,
  Stack,
  Title,
} from "@mantine/core";
import { ReturnBasisSelect } from "./return-basis-select";
import { accountReturnBasisLabel } from "@/shared/accounts/account-return-display";
import type {
  AccountReturnBasis,
  AccountReturnResult,
} from "@/shared/accounts/account-returns";
import { ReturnValue } from "./return-values";

export function AccountReturnSummaryView(args: {
  basis?: AccountReturnBasis;
  onBasisChange?: (basis: AccountReturnBasis) => void;
  data?: AccountReturnResult;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  onViewCalculation: () => void;
}) {
  const { t } = useTranslation("reports");

  const basis = args.basis ?? "annualized";
  if (args.data && !args.data.applicable) return null;
  return (
    <Card withBorder radius="md" p="md" mb="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={4}>
            {t("reports:returnSinceStart", {
              basis: accountReturnBasisLabel(basis, t),
            })}
          </Title>
          {args.onBasisChange && (
            <ReturnBasisSelect value={basis} onChange={args.onBasisChange} />
          )}
          <Button
            size="xs"
            variant="subtle"
            disabled={!args.data}
            onClick={args.onViewCalculation}
          >
            {t("reports:viewCalculation")}
          </Button>
        </Group>
        {args.loading ? (
          <Loader size="sm" aria-label={t("reports:loadingReturn")} />
        ) : null}
        {args.error ? (
          <Alert color="red" title={t("reports:returnUnavailable")}>
            {args.error}
            <Button onClick={args.onRetry}>{t("reports:retry")}</Button>
          </Alert>
        ) : null}
        {args.data ? <ReturnValue data={args.data} basis={basis} /> : null}
      </Stack>
    </Card>
  );
}
