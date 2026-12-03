-- A narration job is only ever made with the chosen engine, so the Alibaba voice has one text destination.
update public.narration_engines set text_destination = 'Alibaba Cloud (Singapore)' where id = 'qwen-audio-plus';
