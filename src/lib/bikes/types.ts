export const BIKE_STATUS = { behalten: "Bleibt", verkaufen: "Zu verkaufen", verkauft: "Verkauft" } as const;
export type BikeStatus = keyof typeof BIKE_STATUS;

export type BikeTask = {
  id: string;
  bike_id: string;
  titel: string;
  notiz: string | null;
  wichtig: boolean;
  faellig: string | null;
  erledigt_am: string | null;
};

export type Bike = {
  id: string;
  name: string;
  modell: string | null;
  baujahr: number | null;
  km: number | null;
  status: BikeStatus;
  hu_bis: string | null;
  notiz: string | null;
};

export type BikeInput = Omit<Bike, "id">;
