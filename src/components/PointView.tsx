import { PLACE_NAMES, type PointId } from '../placeholder';
import DetailsList from './DetailsList';
import RadarPlaceholder from './RadarPlaceholder';
import RentCard from './RentCard';

type Props = { point: PointId };

export default function PointView({ point }: Props) {
  return (
    <>
      <p className="place-heading">
        <span className="point-badge">{point}</span>
        {PLACE_NAMES[point]}
      </p>
      <section className="card">
        <h2>六軸評分</h2>
        <RadarPlaceholder point={point} />
      </section>
      <RentCard />
      <DetailsList />
    </>
  );
}
