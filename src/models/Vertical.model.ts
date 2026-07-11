import { model, Schema } from 'mongoose';

/**
 * `verticals` — config, not code (§7.2).
 *
 * Adding a vertical = insert one document + write one ingest mapping. Nothing on
 * the `businesses` root is vertical-specific, so this never triggers a migration.
 */
export interface IVertical {
  _id: string; // the vertical key, e.g. "dentist"
  label: string;
  entity_kind: string; // default entity.kind for the vertical
  registries: string[];
  attribute_schema: Record<string, unknown>; // JSON Schema validating businesses.attributes
  service_vocabulary: string[];
  display: {
    credential_fields: Array<{ label: string; path: string }>;
    hero?: string;
  };
  trust_weights: Record<string, number>;
}

const verticalSchema = new Schema<IVertical>(
  {
    _id: { type: String, required: true },
    label: { type: String, required: true },
    entity_kind: { type: String, required: true },
    registries: { type: [String], default: [] },
    attribute_schema: { type: Schema.Types.Mixed, default: {} },
    service_vocabulary: { type: [String], default: [] },
    display: {
      credential_fields: [{ label: String, path: String }],
      hero: String,
    },
    trust_weights: { type: Schema.Types.Mixed, default: {} },
  },
  { collection: 'verticals', _id: false },
);

export const Vertical = model<IVertical>('Vertical', verticalSchema);
