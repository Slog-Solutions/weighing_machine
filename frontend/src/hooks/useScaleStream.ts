import { useScaleContext } from '../context/ScaleContext';

export function useScaleStream(_deviceId: number = 1) {
  return useScaleContext();
}
