import { FieldValues, useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { DepositFieldDef, DepositKind } from './depositKinds';
import { OtpDateField } from './OtpDateField';

const LEADING_ZEROS = /^0+/;
const LEADING_ZEROS_BEFORE_DIGIT = /^0+(?=\d)/;
const RATE_STEP = '0.1';

function parseAmountInput(raw: string): number {
  return parseFloat(raw.replace(LEADING_ZEROS, '') || '0') || 0;
}

function parseRateInput(raw: string): number {
  return parseFloat(raw.replace(LEADING_ZEROS_BEFORE_DIGIT, '')) || 0;
}

interface FieldInputProps {
  def: DepositFieldDef<FieldValues>;
  value: unknown;
  onChange: (value: unknown) => void;
  onBlur: () => void;
}

function DepositFieldInput({ def, value, onChange, onBlur }: FieldInputProps) {
  switch (def.input) {
    case 'date':
      return <OtpDateField value={value as Date | undefined} onChange={onChange} />;
    case 'amount':
      return (
        <Input
          placeholder={def.placeholder}
          type="number"
          value={(value as number) || ''}
          onBlur={onBlur}
          onChange={(event) => onChange(parseAmountInput(event.target.value))}
        />
      );
    case 'rate':
      return (
        <Input
          placeholder={def.placeholder}
          type="number"
          step={RATE_STEP}
          value={(value as number) || ''}
          onBlur={onBlur}
          onChange={(event) => onChange(parseRateInput(event.target.value))}
        />
      );
    case 'text':
      return (
        <Input
          placeholder={def.placeholder}
          value={(value as string) ?? ''}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }
}

interface DepositFormProps<TDeposit, TValues extends FieldValues, TPayload> {
  kind: DepositKind<TDeposit, TValues, TPayload>;
  editing: TDeposit | null;
  isPending: boolean;
  onSubmit: (values: TValues) => Promise<void>;
}

function DepositForm<TDeposit, TValues extends FieldValues, TPayload>({
  kind,
  editing,
  isPending,
  onSubmit,
}: DepositFormProps<TDeposit, TValues, TPayload>) {
  const form = useForm<TValues, unknown, TValues>({
    resolver: kind.resolver,
    defaultValues: editing ? kind.toFormValues(editing) : kind.emptyFormValues,
  });

  const submitLabel = editing ? 'Save Changes' : `Add ${kind.singular}`;
  const pendingLabel = editing ? 'Saving...' : 'Adding...';

  return (
    <Form {...form}>
      <form className="space-y-4 py-4" onSubmit={form.handleSubmit(onSubmit)}>
        {kind.fields.map((def) => (
          <FormField
            key={def.name}
            control={form.control}
            name={def.name}
            render={({ field }) => (
              <FormItem>
                <FormLabel>{def.label}</FormLabel>
                <FormControl>
                  <DepositFieldInput
                    def={def as DepositFieldDef<FieldValues>}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        ))}
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? pendingLabel : submitLabel}
        </Button>
      </form>
    </Form>
  );
}

interface DepositFormDialogProps<TDeposit, TValues extends FieldValues, TPayload>
  extends DepositFormProps<TDeposit, TValues, TPayload> {
  open: boolean;
  formKey: string;
  onOpenChange: (open: boolean) => void;
}

export function DepositFormDialog<TDeposit, TValues extends FieldValues, TPayload>({
  open,
  formKey,
  onOpenChange,
  ...formProps
}: DepositFormDialogProps<TDeposit, TValues, TPayload>) {
  const title = `${formProps.editing ? 'Edit' : 'Add'} ${formProps.kind.singular}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DepositForm key={formKey} {...formProps} />
      </DialogContent>
    </Dialog>
  );
}
