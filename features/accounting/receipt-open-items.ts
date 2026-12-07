import {cents} from './journal-model';
import type {OpenItem} from './allocation-model';

/** Never offer settled invoices for a new receipt. Edit RPC restores this receipt's own capacity. */
export function availableReceiptItems(items:OpenItem[]):OpenItem[]{
  return items.filter(item=>cents(item.outstanding)>BigInt(0));
}
