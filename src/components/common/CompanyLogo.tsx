import { API_CONFIG } from '../../config/api.config';
import { CategoryId } from '../../types/release';

export const CompanyLogo = ({ company, size = 24 }: { company: CategoryId; size?: number }) => {
  const category = API_CONFIG.CATEGORIES.find(item => item.id === company);
  if (!category?.logoUrl) return null;
  return <img src={import.meta.env.BASE_URL + category.logoUrl} alt="" aria-hidden="true"
    width={size} height={size} decoding="async" draggable={false}
    className={'shrink-0 object-contain' + (category.monochrome ? ' dark:invert' : '')}
    style={{ width: size, height: size }} />;
};
