import { makeShapes } from './shapes.js';
self.onmessage = ({ data }) => {
  const shapes = makeShapes(data);
  self.postMessage(shapes, shapes);
  self.close();
};
