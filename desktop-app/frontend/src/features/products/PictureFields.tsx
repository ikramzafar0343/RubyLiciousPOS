'use client';

import { useState, type ReactElement } from 'react';
import { classNames, FieldGroup } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { pictureAddress, pictureNames } from '@/shared/menu/pictures';
import { Dish } from '@/shared/ui/Dish';
import { toSmallPicture } from './photo';
import styles from './PictureFields.module.css';

interface PictureProps {
  readonly picture: string;
  readonly onChoose: (picture: string) => void;
}

/** The picture as it will look, and a button for a photo of the manager's own. */
export function PicturePreview({ picture, name, onChoose }: PictureProps & { readonly name: string }): ReactElement {
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const upload = async (file: File): Promise<void> => {
    setIsBusy(true);
    setProblem(null);
    const image = await toSmallPicture(file);
    const answer = image && (await ask('savePicture', { image }));
    setIsBusy(false);
    if (!answer) setProblem('This file cannot be used. Choose a JPG, PNG or WebP photo.');
    else if (!answer.ok) setProblem(answer.message);
    else onChoose(answer.value.pictureId);
  };

  return (
    <div className={styles['preview']}>
      <span className={styles['large']}>
        <Dish picture={picture} name={name} size={164} />
      </span>
      <div className={styles['words']}>
        <p className={styles['name']}>{name}</p>
        <label className={styles['upload']}>
          {isBusy ? 'Making it small…' : 'Upload photo'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={isBusy}
            className={styles['file']}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // The same file can be chosen again after a problem.
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
        </label>
        {problem !== null && (
          <p role="alert" className={styles['problem']}>
            {problem}
          </p>
        )}
      </div>
    </div>
  );
}

export function PictureChoice({ picture, onChoose }: PictureProps): ReactElement {
  return (
    <FieldGroup label="Or choose a picture">
      {pictureNames.map((option, index) => (
        <button
          key={option}
          type="button"
          aria-label={`Picture ${index + 1}`}
          aria-pressed={option === picture}
          onClick={() => onChoose(option)}
          className={classNames(styles['option'], option === picture && styles['chosen'])}
        >
          <img src={pictureAddress(option)} alt="" width={40} height={40} loading="lazy" />
        </button>
      ))}
    </FieldGroup>
  );
}
