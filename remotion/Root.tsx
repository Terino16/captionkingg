import { Composition, type CalculateMetadataFunction } from "remotion";
import fixture from "../fixtures/timeline.json";
import { compositionMeta } from "../lib/timeline/compositionMeta";
import { Timeline } from "../lib/timeline/schema";
import { CaptionedVideo } from "./compositions/CaptionedVideo";
import { captionedVideoSchema, type CaptionedVideoProps } from "./props";

const defaultProps = captionedVideoSchema.parse(fixture);

const calculateMetadata: CalculateMetadataFunction<CaptionedVideoProps> = ({
  props,
}) => {
  const meta = compositionMeta(Timeline.parse(props.timeline));
  return {
    ...meta,
    width: props.outputWidth ?? meta.width,
    height: props.outputHeight ?? meta.height,
  };
};

export function RemotionRoot() {
  return (
    <Composition
      id="CaptionedVideo"
      component={CaptionedVideo}
      schema={captionedVideoSchema}
      defaultProps={defaultProps}
      calculateMetadata={calculateMetadata}
    />
  );
}
