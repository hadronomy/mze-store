import type { ReactNode } from "react";
import { Board } from "../../../components/parcels/board";
import { OnTheWay } from "../../../components/parcels/on-the-way";

export const handle = { breadcrumb: () => "On the way" };

const OnTheWayPage = (): ReactNode => (
  <Board>{({ on_the_way: parcels }, now) => <OnTheWay parcels={parcels} now={now} />}</Board>
);

export default OnTheWayPage;
