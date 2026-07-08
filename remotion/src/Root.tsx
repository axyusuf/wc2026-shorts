import React from "react";
import { Composition } from "remotion";
import { Short } from "./Short";
import { defaultProps } from "./defaultProps";
import type { ShortProps } from "./types";

const FPS = 30;
const WIDTH = 1080;
const HEIGHT = 1920;

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Short"
      component={Short}
      durationInFrames={900}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
      defaultProps={defaultProps}
      calculateMetadata={({ props }: { props: ShortProps }) => {
        const tail = props.tailMs ?? 600;
        const total = (props.durationMs ?? 20000) + tail;
        return {
          durationInFrames: Math.max(FPS, Math.ceil((total / 1000) * FPS)),
        };
      }}
    />
  );
};
